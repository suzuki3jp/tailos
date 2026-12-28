import { imageHost, imageUploadUrl, maxImageBytes } from "@tailos/core/images";
import { expect, test, vi, type TestContext } from "vitest";
import type { Bindings, ImageAdmission } from "@/bindings.ts";
import app from "@/bootstrap/http.ts";
import { publishFromTurn } from "@/bootstrap/image-egress.ts";
import { inspectionFixture } from "@/presentation/mcp/testing.ts";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
}));

const png = Buffer.concat([
  Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
  Buffer.from("pixels"),
]);

async function setup(t: TestContext) {
  const { env, own, other } = await inspectionFixture(t);
  const admitImage = vi.fn(async (): Promise<ImageAdmission> => ({
    state: "admitted",
    runId: own.runId,
  }));
  const getByName = vi.fn((_sessionId: string) => ({ admitImage }));
  const bindings = { ...env, RUNNER: { getByName } } as unknown as Bindings;
  const send = (body: BodyInit, init?: RequestInit, url = imageUploadUrl) =>
    publishFromTurn(
      new Request(url, { method: "POST", body, ...init }),
      bindings,
      own.sessionId,
    );
  return { env, own, other, bindings, admitImage, getByName, send };
}

test("publishes an image that anyone with its URL can see", async (t) => {
  const { env, own, other, getByName, send } = await setup(t);
  const published = await send(png, {
    // Neither the type nor the Session is taken from the request.
    headers: { "Content-Type": "text/html", "X-Session-Id": other.sessionId },
  });
  expect(published.status).toBe(201);
  const { url } = (await published.json()) as { url: string };
  expect(url).toMatch(
    new RegExp(`^${env.TAILOS_PUBLIC_ORIGIN}/images/[A-Za-z0-9_-]{43}$`),
  );
  expect(getByName).toHaveBeenCalledExactlyOnceWith(own.sessionId);

  const shown = await app.fetch(new Request(url), env);
  expect(shown.status).toBe(200);
  expect(Buffer.from(await shown.arrayBuffer())).toEqual(png);
  expect(Object.fromEntries(shown.headers)).toMatchObject({
    "content-type": "image/png",
    "content-length": `${png.length}`,
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });

  // An operator can tell where it came from, and remove it.
  const { objects } = await env.RUN_ARTIFACTS.list({
    prefix: "images/v1/",
    include: ["customMetadata"],
  });
  expect(objects.map(({ customMetadata }) => customMetadata)).toEqual([
    { projectId: own.projectId, sessionId: own.sessionId, runId: own.runId },
  ]);
  await env.RUN_ARTIFACTS.delete(objects[0]!.key);
  expect((await app.fetch(new Request(url), env)).status).toBe(404);

  // The same image gets another URL.
  const again = (await (await send(png)).json()) as { url: string };
  expect(again.url).not.toBe(url);
});

test("accepts an intercepted URL that leaves out the root path", async (t) => {
  const { bindings, own } = await setup(t);
  const request = new Request(imageUploadUrl, { method: "POST", body: png });
  // Node adds the slash to a Request's URL; the deployed container's
  // interception may not.
  Object.defineProperty(request, "url", { value: `http://${imageHost}` });
  const published = await publishFromTurn(request, bindings, own.sessionId);
  expect(published.status).toBe(201);
});

test("serves nothing else that the bucket holds", async (t) => {
  const { env } = await setup(t);
  await env.RUN_ARTIFACTS.put("sessions/v1/secret", "work");
  await env.RUN_ARTIFACTS.put("images/v1/short", "no ID");
  const get = vi.spyOn(env.RUN_ARTIFACTS, "get");
  for (const path of [
    "",
    "short",
    "../../sessions/v1/secret",
    "..%2F..%2Fsessions%2Fv1%2Fsecret",
    `${"a".repeat(43)}.png`,
  ])
    expect(
      (
        await app.fetch(
          new Request(`${env.TAILOS_PUBLIC_ORIGIN}/images/${path}`),
          env,
        )
      ).status,
      path,
    ).toBe(404);
  expect(get).not.toHaveBeenCalled();
  expect(
    (
      await app.fetch(
        new Request(`${env.TAILOS_PUBLIC_ORIGIN}/images/${"a".repeat(43)}`),
        env,
      )
    ).status,
  ).toBe(404);
});

test("refuses what is not an image, or too large, before counting it", async (t) => {
  const { admitImage, send } = await setup(t);
  expect((await send("<svg/>")).status).toBe(415);
  expect((await send("")).status).toBe(415);
  const large = Buffer.concat([png, Buffer.alloc(maxImageBytes)]);
  expect((await send(large)).status).toBe(413);
  // Without a length to check first.
  let pulled = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
  });
  expect((await send(endless, { duplex: "half" } as RequestInit)).status).toBe(
    413,
  );
  expect(pulled).toBeLessThan(10);
  expect((await send(png, {}, `${imageUploadUrl}other`)).status).toBe(404);
  expect((await send(png, { method: "PUT" })).status).toBe(404);
  expect(admitImage).not.toHaveBeenCalled();

  const largest = Buffer.concat([
    png,
    Buffer.alloc(maxImageBytes - png.length),
  ]);
  expect((await send(largest)).status).toBe(201);
});

test("stores nothing without admission, and reports a failed store", async (t) => {
  const { env, bindings, own, admitImage, send } = await setup(t);
  admitImage.mockResolvedValueOnce({ state: "closed" });
  expect((await send(png)).status).toBe(403);
  admitImage.mockRejectedValueOnce(new Error("Runner unavailable"));
  expect((await send(png)).status).toBe(403);
  admitImage.mockResolvedValueOnce({ state: "limit" });
  const limited = await send(png);
  expect(limited.status).toBe(429);
  expect(await limited.json()).toEqual({
    error: expect.stringContaining("20 images"),
  });
  expect((await env.RUN_ARTIFACTS.list()).objects).toEqual([]);

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  t.onTestFinished(() => warn.mockRestore());
  const failed = await publishFromTurn(
    new Request(imageUploadUrl, { method: "POST", body: png }),
    {
      ...bindings,
      RUN_ARTIFACTS: {
        get: async () => null,
        put: async () => {
          throw new Error("private storage detail");
        },
      },
    },
    own.sessionId,
  );
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("private storage detail");
});
