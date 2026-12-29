import type { D1Database } from "@cloudflare/workers-types";
import type { RunStatus } from "@tailos/core/run-status";
import { ExecutionContext, githubJobContext } from "@tailos/core/runner";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  isNotNull,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { SessionStore } from "@/application/sessions/create-session.ts";
import {
  diagnosticEvents,
  diagnosticTraces,
  projects,
  routineSessions,
  runs,
  sessionImages,
  sessionMessages,
  sessions,
  triggerEvents,
} from "@/infrastructure/d1/schema.ts";
import type {
  SessionListStore,
  SessionSummary,
} from "@/application/sessions/list-sessions.ts";
import * as v from "valibot";
import { timelineSnapshotFields, readTimelineSnapshot } from "./timeline.ts";

const triggerSchema = v.object({
  kind: v.picklist(["github.issue", "github.pull-request"]),
  repository: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)),
  number: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
});

function readTrigger(json: string | null) {
  try {
    const trigger = v.parse(triggerSchema, JSON.parse(json ?? "null"));
    const collection =
      trigger.kind === "github.pull-request" ? "pull" : "issues";
    return {
      ...trigger,
      url: `https://github.com/${trigger.repository}/${collection}/${trigger.number}`,
    };
  } catch {
    return null;
  }
}

function readJobContext(json: string | null) {
  if (!json) return undefined;
  try {
    const context = v.safeParse(ExecutionContext, JSON.parse(json));
    const github = context.success
      ? githubJobContext(context.output)
      : undefined;
    return github ? { github } : undefined;
  } catch {
    return undefined;
  }
}

function summary(row: {
  id: string;
  title: string;
  trigger: string | null;
  projectId: string | null;
  createdAt: number;
  updatedAt: number;
  lastSeenAt: number | null;
  runId: string | null;
  runStatus: RunStatus | null;
  errorCode: string | null;
}): SessionSummary {
  return {
    id: row.id,
    title: row.title,
    trigger: readTrigger(row.trigger),
    project: row.projectId ? { id: row.projectId } : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    unread: row.lastSeenAt === null || row.updatedAt > row.lastSeenAt,
    latestRun:
      row.runId && row.runStatus
        ? { id: row.runId, status: row.runStatus, errorCode: row.errorCode }
        : null,
  };
}

/** The account a Session belongs to. */
export async function sessionOwner(database: D1Database, id: string) {
  const [session] = await drizzle(database)
    .select({ ownerId: sessions.ownerId })
    .from(sessions)
    .where(eq(sessions.id, id));
  return session?.ownerId ?? null;
}

/** The Project a Session belongs to, if it has one. */
export async function sessionProject(database: D1Database, id: string) {
  const [session] = await drizzle(database)
    .select({ projectId: sessions.projectId })
    .from(sessions)
    .where(eq(sessions.id, id));
  return session?.projectId ?? null;
}

export function d1Sessions(database: D1Database) {
  const db = drizzle(database);
  const summaries = () =>
    db
      .select({
        id: sessions.id,
        title: sessions.title,
        trigger: sessions.trigger,
        projectId: sessions.projectId,
        createdAt: sessions.createdAt,
        updatedAt: sessions.updatedAt,
        lastSeenAt: sessions.lastSeenAt,
        runId: runs.id,
        runStatus: runs.status,
        errorCode: runs.errorCode,
      })
      .from(sessions)
      .leftJoin(
        runs,
        eq(
          runs.id,
          sql`(SELECT id FROM runs WHERE session_id = ${sessions.id} ORDER BY created_at DESC, id DESC LIMIT 1)`,
        ),
      );
  return {
    async markSeen(id: string, ownerId: string, updatedAt: number) {
      // Only acknowledge the version rendered by the browser.
      await db
        .update(sessions)
        .set({ lastSeenAt: updatedAt })
        .where(
          and(
            eq(sessions.id, id),
            eq(sessions.ownerId, ownerId),
            eq(sessions.updatedAt, updatedAt),
          ),
        );
    },
    async list(
      ...[ownerId, limit, before, projectId, routineId]: Parameters<
        SessionListStore["list"]
      >
    ) {
      const issueRoutine = db
        .select({ id: routineSessions.sessionId })
        .from(routineSessions)
        .where(
          and(
            eq(routineSessions.sessionId, sessions.id),
            typeof routineId === "string"
              ? eq(routineSessions.routineId, routineId)
              : undefined,
          ),
        );
      const scheduledRoutine = db
        .select({ id: triggerEvents.id })
        .from(triggerEvents)
        .innerJoin(runs, eq(runs.id, triggerEvents.runId))
        .where(
          and(
            eq(runs.sessionId, sessions.id),
            typeof routineId === "string"
              ? eq(triggerEvents.routineId, routineId)
              : isNotNull(triggerEvents.routineId),
            eq(triggerEvents.source, "schedule"),
            eq(triggerEvents.disposition, "started"),
          ),
        );
      const rows = await summaries()
        .where(
          and(
            eq(sessions.ownerId, ownerId),
            projectId === undefined
              ? undefined
              : eq(sessions.projectId, projectId),
            routineId === null
              ? and(notExists(issueRoutine), notExists(scheduledRoutine))
              : undefined,
            typeof routineId === "string"
              ? or(exists(issueRoutine), exists(scheduledRoutine))
              : undefined,
            before
              ? sql`(${sessions.updatedAt}, ${sessions.id}) < (${before.updatedAt}, ${before.id})`
              : undefined,
          ),
        )
        .orderBy(desc(sessions.updatedAt), desc(sessions.id))
        .limit(limit);
      return rows.map(summary);
    },
    async find(ownerId: string, id: string) {
      const [row] = await summaries().where(
        and(eq(sessions.id, id), eq(sessions.ownerId, ownerId)),
      );
      return row ? summary(row) : null;
    },
    async create({
      messages,
      ...session
    }: Parameters<SessionStore<unknown>["create"]>[0]) {
      await db.batch([
        db.insert(sessions).values(session),
        ...messages.map((message) =>
          db.insert(sessionMessages).values(message),
        ),
      ]);
    },
    async read(id: string, owner: string, projectId?: string) {
      const ownedSession = db
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.id, id),
            eq(sessions.ownerId, owner),
            projectId === undefined
              ? undefined
              : eq(sessions.projectId, projectId),
          ),
        );
      // Read the reply and Run status from the same D1 snapshot.
      const [[session], messages, executions, timeline, images] =
        await db.batch([
          ownedSession,
          db
            .select({
              message: sessionMessages,
              executionContext: runs.executionContext,
            })
            .from(sessionMessages)
            .leftJoin(
              runs,
              and(
                eq(sessionMessages.seq, 1),
                eq(runs.sessionId, sessionMessages.sessionId),
                eq(runs.startMessageId, sessionMessages.id),
              ),
            )
            .where(and(eq(sessionMessages.sessionId, id), exists(ownedSession)))
            .orderBy(asc(sessionMessages.seq)),
          db
            .select({
              id: runs.id,
              status: runs.status,
              result: runs.result,
              errorCode: runs.errorCode,
              startMessageId: runs.startMessageId,
              // The Model Provider the Turn ran on, which names its replies.
              engine: sql<
                string | null
              >`CASE WHEN json_valid(${runs.executionContext}) THEN json_extract(${runs.executionContext}, '$.engine') ELSE NULL END`,
              model: sql<
                string | null
              >`CASE WHEN json_valid(${runs.executionContext}) THEN json_extract(${runs.executionContext}, '$.model') ELSE NULL END`,
              effort: sql<
                string | null
              >`CASE WHEN json_valid(${runs.executionContext}) THEN json_extract(${runs.executionContext}, '$.effort') ELSE NULL END`,
              agentDurationMs: sql<number | null>`(
              SELECT sum(json_extract(${diagnosticEvents.attributes}, '$.durationMs'))
              FROM ${diagnosticEvents}
              WHERE ${diagnosticEvents.traceId} = ${diagnosticTraces.id}
                AND ${diagnosticEvents.name} = 'span.finished'
                AND json_extract(${diagnosticEvents.attributes}, '$.operation') = 'agent'
            )`,
            })
            .from(runs)
            .leftJoin(
              diagnosticTraces,
              and(
                eq(diagnosticTraces.runId, runs.id),
                eq(diagnosticTraces.ownerId, owner),
                sql`${diagnosticTraces.expiresAt} > ${Date.now()}`,
              ),
            )
            .where(and(eq(runs.sessionId, id), exists(ownedSession)))
            .orderBy(asc(runs.createdAt), asc(runs.id)),
          db
            .select(timelineSnapshotFields(id, Date.now()))
            .from(sessions)
            .where(and(eq(sessions.id, id), exists(ownedSession))),
          db
            .select({
              id: sessionImages.id,
              runId: sessionImages.runId,
              alt: sessionImages.alt,
            })
            .from(sessionImages)
            .where(and(eq(sessionImages.sessionId, id), exists(ownedSession)))
            .orderBy(asc(sessionImages.seq)),
        ]);
      if (!session) return null;
      return {
        session,
        messages: messages.map(({ message, executionContext }) => {
          const jobContext = readJobContext(executionContext);
          // Only a reply shows its Turn's images: a Run that failed has none.
          const attached =
            message.authorKind === "agent"
              ? images
                  .filter((image) => image.runId === message.runId)
                  .map(({ id, alt }) => ({ id, alt }))
              : [];
          return {
            ...message,
            ...(jobContext && { jobContext }),
            ...(attached.length > 0 && { images: attached }),
          };
        }),
        runs: executions,
        timeline: readTimelineSnapshot(timeline[0]),
      };
    },
    async projectName(id: string, ownerId: string) {
      const [project] = await db
        .select({ name: projects.name })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)));
      return project?.name || null;
    },
  };
}
