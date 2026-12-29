import {
  imageHost,
  imageUploadUrl,
  maxImageAltLength,
  maxImageBytes,
  sessionImageUploadUrl,
} from "@tailos/core/images";
import { expect, test, vi, type TestContext } from "vitest";
import type { Bindings, ImageAdmission } from "@/bindings.ts";
import app from "@/bootstrap/http.ts";
import { publishFromTurn, receiveFromTurn } from "@/bootstrap/image-egress.ts";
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
  const { env, own, other, operator } = await inspectionFixture(t);
  const admitImage = vi.fn(async (_use?: string): Promise<ImageAdmission> => ({
    state: "admitted",
    runId: own.runId,
    seq: 1,
  }));
  const getByName = vi.fn((_sessionId: string) => ({ admitImage }));
  const bindings = { ...env, RUNNER: { getByName } } as unknown as Bindings;
  const send = (body: BodyInit, init?: RequestInit, url = imageUploadUrl) =>
    publishFromTurn(
      new Request(url, { method: "POST", body, ...init }),
      bindings,
      own.sessionId,
    );
  const attach = (
    body: BodyInit,
    alt: string | null = "The page",
    init?: RequestInit,
  ) => {
    const url = new URL(sessionImageUploadUrl);
    if (alt !== null) url.searchParams.set("alt", alt);
    return receiveFromTurn(
      new Request(url, { method: "POST", body, ...init }),
      bindings,
      own.sessionId,
    );
  };
  return {
    env,
    own,
    other,
    operator,
    bindings,
    admitImage,
    getByName,
    send,
    attach,
  };
}

test("publishes an image that anyone with its URL can see", async (t) => {
  const { env, own, other, getByName, admitImage, send } = await setup(t);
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
  expect(admitImage).toHaveBeenCalledExactlyOnceWith("public");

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

/** The reply of the seeded Run, which then shows the Run's images. */
async function reply(env: Bindings, own: { sessionId: string; runId: string }) {
  await env.DB.prepare(
    "INSERT INTO session_messages (id, session_id, seq, author_kind, body, run_id, created_at) VALUES (?, ?, 2, 'agent', 'Done', ?, 2000)",
  )
    .bind(crypto.randomUUID(), own.sessionId, own.runId)
    .run();
}

test("attaches an image that only the Session's owner sees, below the reply", async (t) => {
  const { env, own, other, operator, admitImage, attach } = await setup(t);
  // Neither the type nor the Session is taken from the request.
  const attached = await attach(png, "  The settings page  ", {
    headers: { "Content-Type": "text/html", "X-Session-Id": other.sessionId },
  });
  expect(attached.status).toBe(201);
  const { id } = (await attached.json()) as { id: string };
  expect(admitImage).toHaveBeenCalledExactlyOnceWith("session");

  // Private, next to the Session's work, and not where published ones are.
  const { objects } = await env.RUN_ARTIFACTS.list();
  expect(objects.map(({ key }) => key)).toEqual([
    `sessions/v1/${own.sessionId}/images/${id}`,
  ]);
  for (const path of [id, `../sessions/v1/${own.sessionId}/images/${id}`])
    expect(
      (
        await app.fetch(
          new Request(`${env.TAILOS_PUBLIC_ORIGIN}/images/${path}`),
          env,
        )
      ).status,
    ).toBe(404);

  const read = (sessionId: string, cookie = operator.cookie) =>
    app.request(
      `${env.TAILOS_PUBLIC_ORIGIN}/v1/sessions/${sessionId}/images/${id}`,
      { headers: { Cookie: cookie } },
      env,
    );
  const shown = await read(own.sessionId);
  expect(shown.status).toBe(200);
  expect(Buffer.from(await shown.arrayBuffer())).toEqual(png);
  expect(Object.fromEntries(shown.headers)).toMatchObject({
    "content-type": "image/png",
    "content-length": `${png.length}`,
    // Like the rest of what the owner reads: nothing keeps it after logout.
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  expect((await read(own.sessionId, "")).status).toBe(401);
  expect((await read(other.sessionId)).status).toBe(404);
  await env.DB.prepare(
    "UPDATE sessions SET owner_id = 'other-owner' WHERE id = ?",
  )
    .bind(own.sessionId)
    .run();
  expect((await read(own.sessionId)).status).toBe(404);
  await env.DB.prepare("UPDATE sessions SET owner_id = ? WHERE id = ?")
    .bind(operator.id, own.sessionId)
    .run();

  // The failed Run has no reply, so nothing shows its image.
  const detail = async () =>
    (
      await app.request(
        `${env.TAILOS_PUBLIC_ORIGIN}/v1/sessions/${own.sessionId}`,
        { headers: { Cookie: operator.cookie } },
        env,
      )
    ).json() as Promise<{ messages: object[] }>;
  expect(JSON.stringify(await detail())).not.toContain(id);
  await reply(env, own);
  expect((await detail()).messages).toEqual([
    expect.not.objectContaining({ images: expect.anything() }),
    expect.objectContaining({
      authorKind: "agent",
      images: [{ id, alt: "The settings page" }],
    }),
  ]);
});

test("shows a reply's images in the order they were attached", async (t) => {
  const { env, own, operator, admitImage, attach } = await setup(t);
  await reply(env, own);
  const ids = [];
  for (const seq of [2, 1, 3]) {
    admitImage.mockResolvedValueOnce({
      state: "admitted",
      runId: own.runId,
      seq,
    });
    const attached = await attach(png, `Image ${seq}`);
    ids[seq] = ((await attached.json()) as { id: string }).id;
  }
  const response = await app.request(
    `${env.TAILOS_PUBLIC_ORIGIN}/v1/projects/${own.projectId}/sessions/${own.sessionId}`,
    { headers: { Cookie: operator.cookie } },
    env,
  );
  const { detail } = (await response.json()) as {
    detail: { messages: { images?: { id: string; alt: string }[] }[] };
  };
  expect(detail.messages[1]!.images).toEqual([
    { id: ids[1], alt: "Image 1" },
    { id: ids[2], alt: "Image 2" },
    { id: ids[3], alt: "Image 3" },
  ]);
});

test("refuses an attachment without a description, or past the limit", async (t) => {
  const { env, admitImage, attach } = await setup(t);
  for (const alt of [null, "", "   ", "a".repeat(maxImageAltLength + 1)])
    expect((await attach(png, alt)).status, String(alt)).toBe(400);
  expect((await attach("<svg/>")).status).toBe(415);
  expect(admitImage).not.toHaveBeenCalled();
  expect((await attach(png, "a".repeat(maxImageAltLength))).status).toBe(201);

  admitImage.mockResolvedValueOnce({ state: "closed" });
  expect((await attach(png)).status).toBe(403);
  admitImage.mockResolvedValueOnce({ state: "limit" });
  const limited = await attach(png);
  expect(limited.status).toBe(429);
  expect(await limited.json()).toEqual({
    error: expect.stringContaining("attached 10 images"),
  });
  expect((await env.RUN_ARTIFACTS.list()).objects).toHaveLength(1);
});

test("reports an attachment that could not be stored", async (t) => {
  const { env, bindings, own } = await setup(t);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  t.onTestFinished(() => warn.mockRestore());
  const url = new URL(sessionImageUploadUrl);
  url.searchParams.set("alt", "The page");
  // The Run is not this Session's, so D1 refuses the record.
  const failed = await receiveFromTurn(
    new Request(url, { method: "POST", body: png }),
    {
      ...bindings,
      RUNNER: {
        getByName: () => ({
          admitImage: async () => ({
            state: "admitted",
            runId: crypto.randomUUID(),
            seq: 1,
          }),
        }),
      },
    } as unknown as Bindings,
    own.sessionId,
  );
  expect(failed.status).toBe(503);
  expect(
    await env.DB.prepare("SELECT count(*) AS n FROM session_images").first("n"),
  ).toBe(0);
});

test("sends the rest of the host's paths to publishing", async (t) => {
  const { admitImage, bindings, own } = await setup(t);
  const response = await receiveFromTurn(
    new Request(imageUploadUrl, { method: "POST", body: png }),
    bindings,
    own.sessionId,
  );
  expect(response.status).toBe(201);
  expect(admitImage).toHaveBeenCalledExactlyOnceWith("public");
  expect(
    (
      await receiveFromTurn(
        new Request(`${sessionImageUploadUrl}?alt=x`, {
          method: "PUT",
          body: png,
        }),
        bindings,
        own.sessionId,
      )
    ).status,
  ).toBe(404);
});
