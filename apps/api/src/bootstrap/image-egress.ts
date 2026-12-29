import {
  imageUploadUrl,
  maxImageAltLength,
  maxImageBytes,
  maxSessionImages,
  sessionImageUploadUrl,
} from "@tailos/core/images";
import { WorkerEntrypoint } from "cloudflare:workers";
import { imageType } from "@/application/images/image-type.ts";
import type { Bindings, ImageUse } from "@/bindings.ts";
import {
  maxPublishedImages,
  type ImageUploadProps,
} from "@/infrastructure/cloudflare/runner-container.ts";
import { recordSessionImage } from "@/infrastructure/d1/session-images.ts";
import { sessionProject } from "@/infrastructure/d1/sessions.ts";
import { storeImage } from "@/infrastructure/r2/images.ts";
import { storeSessionImage } from "@/infrastructure/r2/session-images.ts";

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

const uses = {
  public: { verb: "published", max: maxPublishedImages },
  session: { verb: "attached", max: maxSessionImages },
} satisfies Record<ImageUse, unknown>;

/**
 * The image the request carries, counted for the Session's current Turn, or
 * the refusal to answer with. The Session comes from whose container the
 * request left: nothing in the request is used to decide it.
 */
async function admitFromTurn(
  request: Request,
  env: Bindings,
  sessionId: string,
  use: ImageUse,
) {
  const bytes = await readImageBody(request);
  if (!bytes)
    return refused(
      413,
      `The image is larger than ${maxImageBytes / 1024 / 1024} MiB.`,
    );
  const contentType = imageType(bytes);
  if (!contentType)
    return refused(415, "Only PNG, JPEG, GIF and WebP images are accepted.");
  const { verb, max } = uses[use];
  const admission = await env.RUNNER?.getByName(sessionId)
    .admitImage(use)
    .catch(() => undefined);
  if (admission?.state === "limit")
    return refused(
      429,
      `This Turn has already ${verb} ${max} images, the most it can.`,
    );
  if (admission?.state !== "admitted")
    return refused(
      403,
      use === "public"
        ? "Images can be published only while the Agent works on a Turn with a repository."
        : "Images can be attached only while the Agent works on a Turn.",
    );
  return { bytes, contentType, admission };
}

/** Publishes an image from the Agent of a Session's current Turn. */
export async function publishFromTurn(
  request: Request,
  env: Bindings,
  sessionId: string,
): Promise<Response> {
  // Interception matches the host only. The URL is normalized because an
  // intercepted request's may lack the slash of the root path.
  if (new URL(request.url).href !== imageUploadUrl || request.method !== "POST")
    return refused(404, `Send an image by POST to ${imageUploadUrl}.`);
  const image = await admitFromTurn(request, env, sessionId, "public");
  if (image instanceof Response) return image;
  const { bytes, contentType, admission } = image;
  const bucket = env.RUN_ARTIFACTS;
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

/**
 * Attaches an image from the Agent of a Session's current Turn to the Turn's
 * reply. It stays private: only the Session's owner sees it, on its page.
 */
export async function attachFromTurn(
  request: Request,
  env: Bindings,
  sessionId: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (
    url.origin + url.pathname !== sessionImageUploadUrl ||
    request.method !== "POST"
  )
    return refused(404, `Send an image by POST to ${sessionImageUploadUrl}.`);
  const alt = url.searchParams.get("alt")?.trim() ?? "";
  if (!alt || alt.length > maxImageAltLength) {
    await request.body?.cancel();
    return refused(
      400,
      `Describe the image in 1 to ${maxImageAltLength} characters.`,
    );
  }
  const image = await admitFromTurn(request, env, sessionId, "session");
  if (image instanceof Response) return image;
  const { bytes, contentType, admission } = image;
  const bucket = env.RUN_ARTIFACTS;
  const id = crypto.randomUUID();
  try {
    if (!bucket) throw new Error("Image storage unavailable");
    // The bytes first: a recorded image is always there to show.
    await storeSessionImage(bucket, sessionId, id, bytes, contentType);
    await recordSessionImage(env.DB, {
      id,
      sessionId,
      runId: admission.runId,
      seq: admission.seq,
      contentType,
      size: bytes.byteLength,
      alt,
      createdAt: Date.now(),
    });
    return Response.json({ id }, { status: 201 });
  } catch {
    // oxlint-disable-next-line no-console -- Record storage failures without image data.
    console.warn("Attaching an image failed", { runId: admission.runId });
    return refused(503, "Tailos could not store the image. Try again later.");
  }
}

/** Where an intercepted request goes: by its path, the host being the same. */
export function receiveFromTurn(
  request: Request,
  env: Bindings,
  sessionId: string,
) {
  const { origin, pathname } = new URL(request.url);
  return origin + pathname === sessionImageUploadUrl
    ? attachFromTurn(request, env, sessionId)
    : publishFromTurn(request, env, sessionId);
}

/** Receives the images the container sends. */
export class ImageUploadEgress extends WorkerEntrypoint<
  Bindings,
  ImageUploadProps
> {
  override fetch(request: Request) {
    return receiveFromTurn(request, this.env, this.ctx.props.sessionId);
  }
}
