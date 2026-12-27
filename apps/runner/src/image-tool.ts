import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { imageUploadUrl, maxImageBytes } from "@tailos/core/images";
import * as v from "valibot";
import * as z from "zod";
import { imageServerName } from "@/image-mcp.ts";

const maxSize = `${maxImageBytes / 1024 / 1024} MiB`;

const description = [
  "Publish an image file, such as a screenshot, and get a URL to show it in a GitHub pull request or issue. Write the URL in the body or comment as Markdown: ![description](URL).",
  "Anyone who knows the URL can open the image without signing in, and it stays public. Do not publish images that show secrets, credentials or personal data.",
  `Accepts PNG, JPEG, GIF and WebP files of up to ${maxSize}.`,
].join("\n\n");

/**
 * Codex shows its model only about the first 250 characters of this, and none
 * of the tools, until the model looks for them.
 */
const imageInstructions =
  "Publish screenshots and other image files to show them in GitHub pull requests and issues. publish_image takes a file's absolute path and returns a public URL to write as Markdown.";

/** An error whose message is for the Agent. */
class PublishFailed extends Error {}

async function readImageFile(path: string) {
  if (!isAbsolute(path))
    throw new PublishFailed("Give the absolute path of the image file.");
  const file = await open(path).catch(() => {
    throw new PublishFailed(`Could not open ${path}.`);
  });
  try {
    const status = await file.stat();
    if (!status.isFile()) throw new PublishFailed(`${path} is not a file.`);
    if (status.size > maxImageBytes)
      throw new PublishFailed(`The image is larger than ${maxSize}.`);
    return await file.readFile();
  } finally {
    await file.close();
  }
}

/** Publishes the image file and resolves to its public URL. */
export async function publishImage(path: string, http: typeof fetch = fetch) {
  const body = await readImageFile(path);
  const response = await http(imageUploadUrl, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(60_000),
  }).catch(() => {
    throw new PublishFailed("Tailos could not be reached. Try again later.");
  });
  const answer: unknown = await response.json().catch(() => undefined);
  const published = v.safeParse(v.object({ url: v.string() }), answer);
  if (response.ok && published.success) return published.output.url;
  const refused = v.safeParse(v.object({ error: v.string() }), answer);
  throw new PublishFailed(
    refused.success
      ? refused.output.error
      : `Tailos answered with status ${response.status}.`,
  );
}

export function createImageMcp(publish = publishImage) {
  const server = new McpServer(
    { name: imageServerName, version: "0.1.0" },
    { instructions: imageInstructions },
  );
  server.registerTool(
    "publish_image",
    {
      description,
      inputSchema: z.strictObject({
        path: z.string().describe("Absolute path of the image file"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ path }) => {
      try {
        return { content: [{ type: "text", text: await publish(path) }] };
      } catch (error) {
        const text =
          error instanceof PublishFailed
            ? error.message
            : "The image could not be published.";
        return { content: [{ type: "text", text }], isError: true };
      }
    },
  );
  return server;
}
