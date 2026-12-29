import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import {
  imageUploadUrl,
  maxImageAltLength,
  maxImageBytes,
  maxSessionImages,
  sessionImageUploadUrl,
} from "@tailos/core/images";
import * as v from "valibot";
import * as z from "zod";
import { imageServerName } from "@/image-mcp.ts";

const maxSize = `${maxImageBytes / 1024 / 1024} MiB`;
const formats = `Accepts PNG, JPEG, GIF and WebP files of up to ${maxSize}`;

const publishDescription = [
  "Publish an image file, such as a screenshot, and get a URL to show it in a GitHub pull request or issue. Write the URL in the body or comment as Markdown: ![description](URL).",
  "Anyone who knows the URL can open the image without signing in, and it stays public. Do not publish images that show secrets, credentials or personal data. To show an image only in your reply to this Session, use attach_image instead.",
  `${formats}.`,
].join("\n\n");

const attachDescription = [
  "Attach an image file, such as a screenshot, to your reply in this Tailos Session. Tailos shows it below your reply, in the order you attach images, only to the Session's owner on its page.",
  "It gets no URL: do not write it in your reply. To show an image in a GitHub pull request or issue, use publish_image instead. Do not attach images that show secrets, credentials or personal data.",
  `${formats}, at most ${maxSessionImages} in a Turn.`,
].join("\n\n");

/**
 * Codex shows its model only about the first 250 characters of this, and none
 * of the tools, until the model looks for them.
 */
const instructions = {
  publish:
    "Show images. attach_image adds an image file to your reply on this Session's page, privately. publish_image returns a public URL to write as Markdown in GitHub pull requests and issues. Both take the file's absolute path.",
  attach:
    "Show images. attach_image adds an image file, such as a screenshot, to your reply on this Session's page, privately. It takes the file's absolute path and a description of the image.",
};

/** An error whose message is for the Agent. */
class SendFailed extends Error {}

async function readImageFile(path: string) {
  if (!isAbsolute(path))
    throw new SendFailed("Give the absolute path of the image file.");
  const file = await open(path).catch(() => {
    throw new SendFailed(`Could not open ${path}.`);
  });
  try {
    const status = await file.stat();
    if (!status.isFile()) throw new SendFailed(`${path} is not a file.`);
    if (status.size > maxImageBytes)
      throw new SendFailed(`The image is larger than ${maxSize}.`);
    return await file.readFile();
  } finally {
    await file.close();
  }
}

/** Sends the image file to Tailos and resolves to its answer when it took it. */
async function sendImage(path: string, url: string, http: typeof fetch) {
  const body = await readImageFile(path);
  const response = await http(url, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(60_000),
  }).catch(() => {
    throw new SendFailed("Tailos could not be reached. Try again later.");
  });
  const answer: unknown = await response.json().catch(() => undefined);
  if (response.ok) return answer;
  const refused = v.safeParse(v.object({ error: v.string() }), answer);
  throw new SendFailed(
    refused.success
      ? refused.output.error
      : `Tailos answered with status ${response.status}.`,
  );
}

/** Publishes the image file and resolves to its public URL. */
export async function publishImage(path: string, http: typeof fetch = fetch) {
  const answer = await sendImage(path, imageUploadUrl, http);
  const published = v.safeParse(v.object({ url: v.string() }), answer);
  if (published.success) return published.output.url;
  throw new SendFailed("Tailos answered without a URL.");
}

/** Attaches the image file to the reply of the Session's current Turn. */
export async function attachImage(
  path: string,
  alt: string,
  http: typeof fetch = fetch,
) {
  const url = new URL(sessionImageUploadUrl);
  url.searchParams.set("alt", alt);
  await sendImage(path, url.href, http);
}

const toolResult = async (send: () => Promise<string>, failure: string) => {
  try {
    return { content: [{ type: "text" as const, text: await send() }] };
  } catch (error) {
    const text = error instanceof SendFailed ? error.message : failure;
    return { content: [{ type: "text" as const, text }], isError: true };
  }
};

/**
 * Every Turn attaches images to its reply. Only one with a repository
 * publishes them: the others cannot write to GitHub.
 */
export function createImageMcp({
  publish: publishes = false,
  publishImage: publish = publishImage,
  attachImage: attach = attachImage,
}: {
  publish?: boolean;
  publishImage?: typeof publishImage;
  attachImage?: typeof attachImage;
} = {}) {
  const server = new McpServer(
    { name: imageServerName, version: "0.2.0" },
    { instructions: instructions[publishes ? "publish" : "attach"] },
  );
  const annotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  };
  server.registerTool(
    "attach_image",
    {
      description: attachDescription,
      inputSchema: z.strictObject({
        path: z.string().describe("Absolute path of the image file"),
        alt: z
          .string()
          .trim()
          .min(1)
          .max(maxImageAltLength)
          .describe("What the image shows, for someone who cannot see it"),
      }),
      annotations,
    },
    ({ path, alt }) =>
      toolResult(async () => {
        await attach(path, alt);
        return "Attached. Tailos shows it below your reply.";
      }, "The image could not be attached."),
  );
  if (publishes)
    server.registerTool(
      "publish_image",
      {
        description: publishDescription,
        inputSchema: z.strictObject({
          path: z.string().describe("Absolute path of the image file"),
        }),
        annotations,
      },
      ({ path }) =>
        toolResult(() => publish(path), "The image could not be published."),
    );
  return server;
}
