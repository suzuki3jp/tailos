import type { TestContext } from "vitest";
import {
  createTestOperator,
  testLoginBindings,
} from "@/infrastructure/auth/testing.ts";
import { d1Sessions } from "@/infrastructure/d1/sessions.ts";
import { createTestBindings } from "@/infrastructure/d1/testing.ts";

const modern = "2026-07-28";

/** An MCP request as a current client sends it, or one of the 2025 protocol. */
export function mcpRequest(
  url: string,
  method: string,
  params: Record<string, unknown> = {},
  { legacy = false, headers = {} as Record<string, string> } = {},
) {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": legacy ? "2025-11-25" : modern,
      ...(!legacy && {
        "Mcp-Method": method,
        ...(typeof params.name === "string" && { "Mcp-Name": params.name }),
      }),
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        ...(!legacy && {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": modern,
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": {
              name: "test",
              version: "1",
            },
          },
        }),
      },
    }),
  });
}

/** The JSON-RPC message of a response, which may arrive as an event. */
export async function mcpMessage(response: Response) {
  const body = await response.text();
  if (response.status !== 200) throw new Error(`${response.status} ${body}`);
  return JSON.parse(
    body.startsWith("event:")
      ? body
          .split("\n")
          .find((line) => line.startsWith("data: "))!
          .slice(6)
      : body,
  );
}

const secret = "must-not-expose";
const installationId = 987_654_321;

/** An operator with everything an Agent can read, and another owner's. */
export async function inspectionFixture(t: TestContext) {
  const bindings = await createTestBindings(t);
  const env = { ...bindings, ...testLoginBindings(bindings.DB) };
  const operator = await createTestOperator(env);
  const { DB } = env;

  async function seed(ownerId: string, repositoryId: number, at = 1000) {
    const projectId = crypto.randomUUID();
    const routineId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const messageId = crypto.randomUUID();
    const runId = crypto.randomUUID();
    const config = {
      repository: `owner/repo-${repositoryId}`,
      repositoryId,
      installationId,
      maxRunMinutes: 30,
      id: projectId,
    };
    const routine = {
      name: "Implement",
      enabled: true,
      trigger: { version: 1, type: "github.issue-label", label: "tailos" },
      allowedActors: ["octocat"],
      prompt: "Fix the issue",
      engine: "codex",
    };
    await DB.prepare(
      "INSERT INTO projects (id, name, owner_id, repository_id, config, created_at, updated_at, updated_by) VALUES (?, 'Project', ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        projectId,
        ownerId,
        repositoryId,
        JSON.stringify(config),
        at,
        at,
        ownerId,
      )
      .run();
    await DB.prepare(
      "INSERT INTO routines (id, project_id, config, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(routineId, projectId, JSON.stringify(routine), at, at, ownerId)
      .run();
    await d1Sessions(DB).create({
      id: sessionId,
      ownerId,
      createdAt: at,
      messages: [
        {
          id: messageId,
          sessionId,
          seq: 1,
          authorKind: "user",
          body: "a".repeat(999) + "😀日本語",
          createdAt: at,
        },
      ],
    });
    await DB.prepare(
      "UPDATE sessions SET project_id = ?, title = 'Broken build', trigger_metadata = ? WHERE id = ?",
    )
      .bind(
        projectId,
        JSON.stringify({
          kind: "github.issue",
          repository: config.repository,
          number: 12,
        }),
        sessionId,
      )
      .run();
    const context = {
      version: 1,
      engine: "codex",
      connectionId: `codex/${crypto.randomUUID()}`,
      model: "gpt-5.5",
      effort: "high",
      instructions: routine.prompt,
      routine: { id: routineId, revision: 1, projectRevision: 1 },
      repository: {
        repository: config.repository,
        repositoryId,
        installationId,
        defaultBranch: "main",
      },
      trigger: { kind: "github.issue-label", issueNumber: 12, label: "tailos" },
    };
    await DB.prepare(`INSERT INTO runs (id, session_id, start_message_id, status, execution_context, step_state, result, error_code, deadline_at, created_at, finished_at)
      VALUES (?, ?, ?, 'failed', ?, ?, '{"kind":"completed"}', 'agent_failed', 2000, ?, 1500)`)
      .bind(
        runId,
        sessionId,
        messageId,
        JSON.stringify(context),
        JSON.stringify({ token: secret }),
        at,
      )
      .run();
    await DB.prepare(
      "INSERT INTO issue_notifications (run_id, comment_id, desired_state, version, applied_version, attempts, lease) VALUES (?, 55, 'failed', 2, 1, 3, ?)",
    )
      .bind(runId, secret)
      .run();
    await DB.prepare(`INSERT INTO session_inbox (session_id, source, idempotency_key, delivery_id, routine_id, routine_revision, author_kind, body, execution_context, timeout_ms, received_at, run_id)
      VALUES (?, 'github.issue-label', ?, 'delivery-1', ?, 1, 'automation', 'first', ?, 1000, ?, ?),
        (?, 'github.issue-comment', ?, 'delivery-2', ?, 1, 'user', 'waiting', ?, 1000, ?, NULL)`)
      .bind(
        sessionId,
        crypto.randomUUID(),
        routineId,
        JSON.stringify(context),
        at,
        runId,
        sessionId,
        crypto.randomUUID(),
        routineId,
        JSON.stringify(context),
        at + 1,
      )
      .run();
    // As admission leaves it, with a command recorded by the Runner.
    const artifactId = crypto.randomUUID();
    const itemId = `${runId}/command`;
    const traceId = `run/${runId}`;
    const expiresAt = Date.now() + 60_000;
    await DB.batch([
      DB.prepare(
        "INSERT INTO diagnostic_traces (id, owner_id, session_id, run_id, source, created_at, expires_at, capture_state, dropped) VALUES (?, ?, ?, ?, 'run', ?, ?, 'partial', 2)",
      ).bind(traceId, ownerId, sessionId, runId, at, expiresAt),
      DB.prepare(
        "INSERT INTO diagnostic_events (event_id, trace_id, span_id, producer_id, occurred_at, received_at, name, attributes, artifact_id) VALUES (?, ?, 'command', 'runner', ?, ?, 'span.finished', '{\"operation\":\"command\"}', ?)",
      ).bind(`${runId}/event`, traceId, at, at, artifactId),
      DB.prepare(
        "INSERT INTO diagnostic_artifacts (id, trace_id, span_id, object_key, digest, bytes, expires_at) VALUES (?, ?, 'command', ?, 'digest', 10, ?)",
      ).bind(artifactId, traceId, `private-key/${artifactId}`, expiresAt),
      DB.prepare(`INSERT INTO session_activity_items (id, session_id, run_id, kind, label, status, started_at, finished_at, duration_ms, exit_code, revision, first_cursor, output_artifact, output_event, body_expires_at, expires_at)
        VALUES (?, ?, ?, 'command', 'pnpm test', 'failed', ?, ?, 40, 1, 2, ?, ?, ?, ?, ?)`).bind(
        itemId,
        sessionId,
        runId,
        at,
        at + 40,
        repositoryId,
        artifactId,
        `${runId}/event`,
        expiresAt,
        expiresAt,
      ),
    ]);
    return {
      projectId,
      routineId,
      sessionId,
      messageId,
      runId,
      traceId,
      artifactId,
      itemId,
    };
  }
  const own = await seed(operator.id, 1);
  const other = await seed("other-owner", 2);
  return { env, operator, seed, own, other, secret, installationId };
}

export type Seeded = Awaited<ReturnType<typeof inspectionFixture>>["own"];

/** Every tool that takes an ID, with the IDs of what was seeded. */
export const readsById = (seeded: Seeded): [string, object][] => [
  ["get_project", { projectId: seeded.projectId }],
  ["list_routines", { projectId: seeded.projectId }],
  ["get_routine", { routineId: seeded.routineId }],
  ["list_routine_changes", { projectId: seeded.projectId }],
  ["get_session", { sessionId: seeded.sessionId }],
  ["read_message", { messageId: seeded.messageId }],
  ["list_queued_messages", { sessionId: seeded.sessionId }],
  ["get_run", { runId: seeded.runId }],
  ["get_run_log", { runId: seeded.runId }],
  ["read_run_log_item", { itemId: seeded.itemId }],
  ["read_run_artifact", { runId: seeded.runId, file: "result.json" }],
  ["list_events", { traceId: seeded.traceId }],
  ["list_artifacts", { traceId: seeded.traceId }],
  ["read_diagnostic_artifact", { artifactId: seeded.artifactId }],
];
/** Every other tool: they list what the owner has. */
export const listings = [
  "get_usage",
  "get_account",
  "list_projects",
  "list_project_changes",
  "list_sessions",
  "list_runs",
  "list_traces",
];
