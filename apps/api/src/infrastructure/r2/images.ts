import type { RunArtifactsBucket } from "@/bindings.ts";

/** Where a published image came from, to find and remove it later. */
export type ImageSource = {
  projectId: string | null;
  sessionId: string;
  runId: string;
};

const key = (id: string) => `images/v1/${id}`;
/** 256 random bits: knowing the ID is what lets someone see the image. */
const idPattern = /^[A-Za-z0-9_-]{43}$/;

/** Keeps an image until an operator removes it, and returns its new ID. */
export async function storeImage(
  bucket: RunArtifactsBucket,
  bytes: Uint8Array,
  contentType: string,
  { projectId, sessionId, runId }: ImageSource,
) {
  const id = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString(
    "base64url",
  );
  await bucket.put(key(id), bytes, {
    httpMetadata: { contentType },
    customMetadata: { ...(projectId && { projectId }), sessionId, runId },
  });
  return id;
}

export async function readImage(bucket: RunArtifactsBucket, id: string) {
  if (!idPattern.test(id)) return null;
  const object = await bucket.get(key(id));
  const contentType = object?.httpMetadata?.contentType;
  if (!object || !contentType) return null;
  return { body: object.body as BodyInit, contentType, size: object.size };
}
