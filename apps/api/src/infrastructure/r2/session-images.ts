import type { RunArtifactsBucket } from "@/bindings.ts";

/** Next to the Session's saved work, which is private too. */
const key = (sessionId: string, id: string) =>
  `sessions/v1/${sessionId}/images/${id}`;

/** Keeps an image attached to a reply until an operator removes it. */
export async function storeSessionImage(
  bucket: RunArtifactsBucket,
  sessionId: string,
  id: string,
  bytes: Uint8Array,
  contentType: string,
) {
  await bucket.put(key(sessionId, id), bytes, {
    httpMetadata: { contentType },
  });
}

/** The image's bytes, for its owner: D1 tells whose it is. */
export async function readSessionImage(
  bucket: RunArtifactsBucket,
  sessionId: string,
  id: string,
) {
  const object = await bucket.get(key(sessionId, id));
  return object ? { body: object.body as BodyInit, size: object.size } : null;
}
