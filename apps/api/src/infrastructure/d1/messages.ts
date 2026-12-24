import type { D1Database } from "@cloudflare/workers-types";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { SessionReads } from "@/application/inspection/inspection.ts";
import { sessionInbox, sessionMessages, sessions } from "./schema.ts";

/** Bounded reads of a Session's conversation, for its owner. */
export function d1Messages(
  database: D1Database,
): Pick<SessionReads, "messages" | "messageBody" | "queued"> {
  const db = drizzle(database);
  return {
    messages(ownerId, sessionId, afterSeq, limit) {
      return db
        .select({
          id: sessionMessages.id,
          seq: sessionMessages.seq,
          authorKind: sessionMessages.authorKind,
          runId: sessionMessages.runId,
          createdAt: sessionMessages.createdAt,
          body: sql<string>`substr(${sessionMessages.body}, 1, 1000)`,
          bodyLength: sql<number>`length(${sessionMessages.body})`,
        })
        .from(sessionMessages)
        .innerJoin(sessions, eq(sessions.id, sessionMessages.sessionId))
        .where(
          and(
            eq(sessions.id, sessionId),
            eq(sessions.ownerId, ownerId),
            gt(sessionMessages.seq, afterSeq),
          ),
        )
        .orderBy(asc(sessionMessages.seq))
        .limit(limit);
    },
    async messageBody(ownerId, id) {
      const [row] = await db
        .select({ body: sessionMessages.body })
        .from(sessionMessages)
        .innerJoin(sessions, eq(sessions.id, sessionMessages.sessionId))
        .where(and(eq(sessionMessages.id, id), eq(sessions.ownerId, ownerId)));
      return row?.body ?? null;
    },
    queued(ownerId, sessionId, afterId, limit) {
      return db
        .select({
          id: sessionInbox.id,
          source: sessionInbox.source,
          deliveryId: sessionInbox.deliveryId,
          routineId: sessionInbox.routineId,
          authorKind: sessionInbox.authorKind,
          receivedAt: sessionInbox.receivedAt,
          body: sessionInbox.body,
        })
        .from(sessionInbox)
        .innerJoin(sessions, eq(sessions.id, sessionInbox.sessionId))
        .where(
          and(
            eq(sessionInbox.sessionId, sessionId),
            eq(sessions.ownerId, ownerId),
            isNull(sessionInbox.runId),
            gt(sessionInbox.id, afterId),
          ),
        )
        .orderBy(asc(sessionInbox.id))
        .limit(limit);
    },
  };
}
