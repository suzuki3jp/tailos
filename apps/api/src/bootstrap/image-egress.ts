import { imageUploadUrl, maxImageBytes } from "@tailos/core/images";
import { WorkerEntrypoint } from "cloudflare:workers";
import { imageType } from "@/application/images/image-type.ts";
import type { Bindings } from "@/bindings.ts";
import {
  maxPublishedImages,
  type ImageUploadProps,
} from "@/infrastructure/cloudflare/runner-container.ts";
import { sessionProject } from "@/infrastructure/d1/sessions.ts";
import { storeImage } from "@/infrastructure/r2/images.ts";

/** The Agent reads the message as its tool's error. */
const refused = (status: number, error: string) =>
  Response.json({ error }, { status });

/** The whole body, or null once it is larger than an image may be. */
async function readImageBody(request: Request) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (Number(request.headers.get("Content-Length")) > maxImageBytes) {
    await request.body?.cancel();
    return null;
  }
  const reader = request.body?.getReader();
  for (;;) {
    const next = await reader?.read();
    if (!next || next.done) return Buffer.concat(chunks);
    size += next.value.byteLength;
    if (size > maxImageBytes) {
      await reader?.cancel();
      return null;
    }
    chunks.push(next.value);
  }
}

/**
 * Publishes an image from the Agent of a Session's current Turn. The Session
 * comes from whose container the request left: nothing in the request is used
 * to decide it.
 */
export async function publishFromTurn(
  request: Request,
  env: Bindings,
  sessionId: string,
): Promise<Response> {
  // Interception matches the host only. The URL is normalized because an
  // intercepted request's may lack the slash of the root path.
  if (new URL(request.url).href !== imageUploadUrl || request.method !== "POST")
    return refused(404, `Send an image by POST to ${imageUploadUrl}.`);
  const bytes = await readImageBody(request);
  if (!bytes)
    return refused(
      413,
      `The image is larger than ${maxImageBytes / 1024 / 1024} MiB.`,
    );
  const contentType = imageType(bytes);
  if (!contentType)
    return refused(415, "Only PNG, JPEG, GIF and WebP images are accepted.");
  const bucket = env.RUN_ARTIFACTS;
  const admission = await env.RUNNER?.getByName(sessionId)
    .admitImage()
    .catch(() => undefined);
  if (admission?.state === "limit")
    return refused(
      429,
      `This Turn has already published ${maxPublishedImages} images, the most it can.`,
    );
  if (admission?.state !== "admitted")
    return refused(
      403,
      "Images can be published only while the Agent works on a Turn.",
    );
  try {
    if (!bucket || !env.TAILOS_PUBLIC_ORIGIN)
      throw new Error("Image storage unavailable");
    const id = await storeImage(bucket, bytes, contentType, {
      projectId: await sessionProject(env.DB, sessionId),
      sessionId,
      runId: admission.runId,
    });
    return Response.json(
      { url: new URL(`/images/${id}`, env.TAILOS_PUBLIC_ORIGIN).href },
      { status: 201 },
    );
  } catch {
    // oxlint-disable-next-line no-console -- Record storage failures without image data.
    console.warn("Publishing an image failed", { runId: admission.runId });
    return refused(503, "Tailos could not store the image. Try again later.");
  }
}

/** Receives the images the container sends. */
export class ImageUploadEgress extends WorkerEntrypoint<
  Bindings,
  ImageUploadProps
> {
  override fetch(request: Request) {
    return publishFromTurn(request, this.env, this.ctx.props.sessionId);
  }
}
