import { mkdtemp, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { maxImageBytes } from "@tailos/core/images";
import { expect, test, vi, type TestContext } from "vitest";
import { publishImage } from "@/image-tool.ts";

const url = `https://api.tailos.example/images/${"a".repeat(43)}`;

async function image(t: TestContext, content = "pixels") {
  const directory = await mkdtemp(join(tmpdir(), "tailos-image-tool-"));
  t.onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "page 1.png");
  await writeFile(path, content);
  return path;
}

test("sends the file's bytes and answers with the public URL", async (t) => {
  const http = vi.fn<typeof fetch>(async () =>
    Response.json({ url }, { status: 201 }),
  );
  expect(await publishImage(await image(t), http)).toBe(url);
  const [address, init] = http.mock.calls[0]!;
  expect(address).toBe("http://images.tailos.internal/");
  expect(init?.method).toBe("POST");
  expect(await new Response(init?.body).text()).toBe("pixels");
});

test("tells the Agent why a file cannot be sent", async (t) => {
  const http = vi.fn<typeof fetch>();
  await expect(publishImage("page.png", http)).rejects.toThrow("absolute path");
  await expect(publishImage("/missing/page.png", http)).rejects.toThrow(
    "Could not open /missing/page.png",
  );
  await expect(publishImage(tmpdir(), http)).rejects.toThrow("not a file");
  const large = await image(t);
  await truncate(large, maxImageBytes + 1);
  await expect(publishImage(large, http)).rejects.toThrow("larger than 5 MiB");
  expect(http).not.toHaveBeenCalled();
});

test("passes on what Tailos refused, and any other failure", async (t) => {
  const path = await image(t);
  const answering = (response: Response) => async () => response;
  await expect(
    publishImage(
      path,
      answering(Response.json({ error: "Only PNG" }, { status: 415 })),
    ),
  ).rejects.toThrow("Only PNG");
  await expect(
    publishImage(path, answering(new Response("oops", { status: 500 }))),
  ).rejects.toThrow("status 500");
  // A success without a URL is not one.
  await expect(
    publishImage(path, answering(Response.json({}))),
  ).rejects.toThrow("status 200");
  await expect(
    publishImage(path, async () => {
      throw new Error("ENOTFOUND");
    }),
  ).rejects.toThrow("could not be reached");
});
