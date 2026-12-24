import type { D1Database } from "@cloudflare/workers-types";
import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { RunReads } from "@/application/inspection/inspection.ts";
import { runSettings } from "@/application/inspection/run-settings.ts";
import {
  issueNotifications,
  runs,
  sessionInbox,
  sessions,
  triggerEvents,
} from "./schema.ts";

const fields = {
  id: runs.id,
  sessionId: runs.sessionId,
  projectId: sessions.projectId,
  startMessageId: runs.startMessageId,
  status: runs.status,
  errorCode: runs.errorCode,
  createdAt: runs.createdAt,
  finishedAt: runs.finishedAt,
  deadlineAt: runs.deadlineAt,
  executionContext: runs.executionContext,
};
const summary = <Row extends { executionContext: string }>({
  executionContext,
  ...run
}: Row) => ({ ...run, settings: runSettings(executionContext) });

/** Reads of the owner's Runs. */
export function d1Runs(database: D1Database): Pick<RunReads, "list" | "find"> {
  const db = drizzle(database);
  return {
    async list(ownerId, limit, { sessionId, projectId, status, before }) {
      const rows = await db
        .select(fields)
        .from(runs)
        .innerJoin(sessions, eq(sessions.id, runs.sessionId))
        .where(
          and(
            eq(sessions.ownerId, ownerId),
            sessionId === undefined ? undefined : eq(runs.sessionId, sessionId),
            projectId === undefined
              ? undefined
              : eq(sessions.projectId, projectId),
            status === undefined ? undefined : eq(runs.status, status),
            before
              ? sql`(${runs.createdAt}, ${runs.id}) < (${before.createdAt}, ${before.id})`
              : undefined,
          ),
        )
        .orderBy(desc(runs.createdAt), desc(runs.id))
        .limit(limit);
      return rows.map(summary);
    },
    async find(ownerId, id) {
      const [run] = await db
        .select({ ...fields, result: runs.result })
        .from(runs)
        .innerJoin(sessions, eq(sessions.id, runs.sessionId))
        .where(and(eq(runs.id, id), eq(sessions.ownerId, ownerId)));
      if (!run) return null;
      const [events, inbox, [notification]] = await db.batch([
        db
          .select({
            source: triggerEvents.source,
            disposition: triggerEvents.disposition,
            receivedAt: triggerEvents.receivedAt,
            deliveryId: triggerEvents.deliveryId,
            routineId: triggerEvents.routineId,
            routineRevision: triggerEvents.routineRevision,
          })
          .from(triggerEvents)
          .where(eq(triggerEvents.runId, id))
          .orderBy(triggerEvents.receivedAt)
          .limit(50),
        db
          .select({
            source: sessionInbox.source,
            receivedAt: sessionInbox.receivedAt,
            deliveryId: sessionInbox.deliveryId,
            routineId: sessionInbox.routineId,
            routineRevision: sessionInbox.routineRevision,
          })
          .from(sessionInbox)
          .where(eq(sessionInbox.runId, id)),
        db
          .select()
          .from(issueNotifications)
          .where(eq(issueNotifications.runId, id)),
      ]);
      return {
        ...summary(run),
        origins: [
          ...events,
          ...inbox.map((message) => ({ ...message, disposition: "started" })),
        ],
        issueNotification: notification
          ? {
              desiredState: notification.desiredState,
              commentId: notification.commentId,
              delivered: notification.appliedVersion >= notification.version,
              attempts: notification.attempts,
              nextAttemptAt: notification.nextAttemptAt,
              errorCategory: notification.errorCategory,
            }
          : null,
      };
    },
  };
}
