import type { D1Database } from "@cloudflare/workers-types";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { sessionImages, sessions } from "./schema.ts";

export type SessionImageRecord = typeof sessionImages.$inferInsert;

/** Records an image attached to a reply, after its bytes are stored. */
export async function recordSessionImage(
  database: D1Database,
  image: SessionImageRecord,
) {
  await drizzle(database).insert(sessionImages).values(image);
}

/** The type of an image in a Session the owner has, or null. */
export async function ownedSessionImage(
  database: D1Database,
  ownerId: string,
  sessionId: string,
  id: string,
) {
  const [image] = await drizzle(database)
    .select({ contentType: sessionImages.contentType })
    .from(sessionImages)
    .innerJoin(sessions, eq(sessions.id, sessionImages.sessionId))
    .where(
      and(
        eq(sessionImages.id, id),
        eq(sessionImages.sessionId, sessionId),
        eq(sessions.ownerId, ownerId),
      ),
    );
  return image ?? null;
}
