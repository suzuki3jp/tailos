import type { Bindings } from "@/bindings.ts";
import { ownedSessionImage } from "@/infrastructure/d1/session-images.ts";
import { readSessionImage } from "@/infrastructure/r2/session-images.ts";

/** An image attached to a reply in a Session the owner has, or null. */
export async function readOwnedSessionImage(
  env: Bindings,
  ownerId: string,
  sessionId: string,
  imageId: string,
) {
  if (!env.RUN_ARTIFACTS) return null;
  // Only IDs that D1 holds for the owner's Session reach the bucket.
  const image = await ownedSessionImage(env.DB, ownerId, sessionId, imageId);
  if (!image) return null;
  const stored = await readSessionImage(env.RUN_ARTIFACTS, sessionId, imageId);
  return stored && { ...stored, contentType: image.contentType };
}
