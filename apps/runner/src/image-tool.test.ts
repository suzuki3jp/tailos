import { mkdtemp, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { maxImageBytes } from "@tailos/core/images";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { expect, test, vi, type TestContext } from "vitest";
import { attachImage, createImageMcp, publishImage } from "@/image-tool.ts";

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
  ).rejects.toThrow("without a URL");
  await expect(
    publishImage(path, async () => {
      throw new Error("ENOTFOUND");
    }),
  ).rejects.toThrow("could not be reached");
});

test("attaches the file with its description to the reply", async (t) => {
  const http = vi.fn<typeof fetch>(async () =>
    Response.json({ id: crypto.randomUUID() }, { status: 201 }),
  );
  await attachImage(await image(t), "The settings page & menu", http);
  const [address, init] = http.mock.calls[0]!;
  expect(address).toBe(
    "http://images.tailos.internal/session-images?alt=The+settings+page+%26+menu",
  );
  expect(init?.method).toBe("POST");
  expect(await new Response(init?.body).text()).toBe("pixels");

  await expect(
    attachImage(await image(t), "x", async () =>
      Response.json(
        { error: "This Turn has already attached 10 images" },
        { status: 429 },
      ),
    ),
  ).rejects.toThrow("already attached 10 images");
});

/** Answers one JSON-RPC request, as the Agent's MCP client would send it. */
async function ask(
  server: () => ReturnType<typeof createImageMcp>,
  method: string,
  params: object = {},
) {
  const response = await createMcpHandler(server, {
    legacy: "stateless",
  }).fetch(
    new Request("http://mcp.test/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const body = await response.text();
  const data = body.startsWith("event:")
    ? body
        .split("\n")
        .find((line) => line.startsWith("data: "))!
        .slice(6)
    : body;
  return JSON.parse(data).result;
}

test("only a Turn with a repository publishes", async () => {
  const names = async (publish: boolean) => {
    const { tools } = await ask(
      () => createImageMcp({ publish }),
      "tools/list",
    );
    return tools.map(({ name }: { name: string }) => name);
  };
  expect(await names(false)).toEqual(["attach_image"]);
  expect(await names(true)).toEqual(["attach_image", "publish_image"]);
});

test("tells the Agent what became of an attachment", async () => {
  const attach = vi.fn<typeof attachImage>(async () => {});
  const call = (args: object) =>
    ask(() => createImageMcp({ attachImage: attach }), "tools/call", {
      name: "attach_image",
      arguments: args,
    });
  expect(await call({ path: "/shot.png", alt: "  The page " })).toMatchObject({
    content: [
      { type: "text", text: expect.stringContaining("below your reply") },
    ],
  });
  expect(attach).toHaveBeenCalledExactlyOnceWith("/shot.png", "The page");
  // A description is required.
  expect(await call({ path: "/shot.png", alt: " " })).toMatchObject({
    isError: true,
  });
  expect(attach).toHaveBeenCalledOnce();
  attach.mockRejectedValueOnce(new Error("private detail"));
  const failed = await call({ path: "/shot.png", alt: "x" });
  expect(failed).toMatchObject({
    isError: true,
    content: [{ text: "The image could not be attached." }],
  });
});
