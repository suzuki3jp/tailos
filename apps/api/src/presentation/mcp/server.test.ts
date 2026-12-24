import { expect, test, type TestContext } from "vitest";
import type { Bindings } from "@/bindings.ts";
import { admitTrigger } from "@/infrastructure/d1/trigger-admission.ts";
import {
  ingestDiagnostics,
  registerDiagnosticProducer,
} from "@/infrastructure/diagnostics/store.ts";
import { inspectionStore } from "@/infrastructure/inspection.ts";
import { writeRunArtifacts } from "@/infrastructure/r2/run-artifacts.ts";
import { serveInspection } from "./server.ts";
import { inspectionFixture, mcpMessage, mcpRequest } from "./testing.ts";

async function setup(t: TestContext) {
  const fixture = await inspectionFixture(t);
  const call = async (
    name: string,
    args: object = {},
    store = inspectionStore(fixture.env),
  ) => {
    const { result } = await mcpMessage(
      await serveInspection(
        mcpRequest("http://mcp.test/mcp", "tools/call", {
          name,
          arguments: args,
        }),
        store,
        fixture.operator.id,
      ),
    );
    return result.structuredContent;
  };
  return { ...fixture, call };
}

test("reads Projects and Routines with their history, without the GitHub installation", async (t) => {
  const { env, operator, own, call, installationId } = await setup(t);
  expect(await call("list_projects")).toEqual({
    items: [{ id: own.projectId, name: "Project", repository: "owner/repo-1" }],
    nextCursor: null,
  });
  expect(await call("get_project", { projectId: own.projectId })).toEqual({
    id: own.projectId,
    name: "Project",
    repository: "owner/repo-1",
    repositoryId: 1,
    maxRunMinutes: 30,
    revision: 1,
    updatedAt: 1000,
  });
  const { items: routines } = await call("list_routines", {
    projectId: own.projectId,
  });
  expect(routines).toMatchObject([{ id: own.routineId, promptLength: 13 }]);
  expect(routines[0]).not.toHaveProperty("prompt");

  await env.DB.prepare(
    "UPDATE routines SET config = json_set(config, '$.prompt', 'New prompt'), revision = 2, updated_by = ? WHERE id = ?",
  )
    .bind(operator.id, own.routineId)
    .run();
  const newest = await call("list_routine_changes", {
    projectId: own.projectId,
    limit: 1,
  });
  expect(newest.items).toMatchObject([
    {
      routineId: own.routineId,
      before: { prompt: "Fix the issue" },
      after: { prompt: "New prompt" },
    },
  ]);
  const oldest = await call("list_routine_changes", {
    projectId: own.projectId,
    limit: 1,
    cursor: newest.nextCursor,
  });
  expect(oldest).toMatchObject({
    items: [{ before: null, after: { prompt: "Fix the issue" } }],
    nextCursor: null,
  });

  // A Run may name a Routine and a Project that are gone.
  await env.DB.batch([
    env.DB.prepare("UPDATE routines SET deleted_at = 5 WHERE id = ?").bind(
      own.routineId,
    ),
    env.DB.prepare("UPDATE projects SET deleted_at = 5 WHERE id = ?").bind(
      own.projectId,
    ),
  ]);
  expect(await call("get_routine", { routineId: own.routineId })).toMatchObject(
    { prompt: "New prompt", revision: 2, deletedAt: 5 },
  );
  expect(await call("get_project", { projectId: own.projectId })).toEqual({
    error: "not_found",
  });
  const changes = await call("list_project_changes");
  expect(changes.items.at(-1)).toMatchObject({
    projectId: own.projectId,
    after: { repository: "owner/repo-1" },
  });
  expect(JSON.stringify(changes)).not.toContain(String(installationId));
});

test("reads a Session as the Web lists it, its messages in parts and those that wait", async (t) => {
  const { env, operator, own, seed, call } = await setup(t);
  const second = await seed(operator.id, 3);
  const first = await call("list_sessions", { limit: 1 });
  const next = await call("list_sessions", {
    limit: 1,
    cursor: first.nextCursor,
  });
  expect(next.nextCursor).toBe(null);
  expect(new Set([...first.items, ...next.items].map(({ id }) => id))).toEqual(
    new Set([own.sessionId, second.sessionId]),
  );
  expect(
    (await call("list_sessions", { projectId: own.projectId })).items,
  ).toMatchObject([
    {
      id: own.sessionId,
      title: "Broken build",
      trigger: { url: "https://github.com/owner/repo-1/issues/12" },
      latestRun: { id: own.runId, status: "failed", errorCode: "agent_failed" },
    },
  ]);

  await env.DB.prepare(
    "INSERT INTO session_messages (id, session_id, seq, author_kind, body, created_at) VALUES ('reply', ?, 2, 'agent', 'reply', 1500)",
  )
    .bind(own.sessionId)
    .run();
  const detail = await call("get_session", {
    sessionId: own.sessionId,
    limit: 1,
  });
  expect(detail.session.title).toBe("Broken build");
  expect(detail.messages[0].body.endsWith("😀")).toBe(true);
  expect(detail.messages[0].bodyLength).toBe(1003);
  expect(
    await call("get_session", {
      sessionId: own.sessionId,
      cursor: detail.nextCursor,
    }),
  ).toMatchObject({ messages: [{ id: "reply" }], nextCursor: null });
  expect(
    await call("read_message", {
      messageId: own.messageId,
      offset: 999,
      limit: 2,
    }),
  ).toEqual({ text: "😀日", nextOffset: 1001, totalLength: 1003 });
  // Only the message that is not a Run yet.
  expect(
    await call("list_queued_messages", { sessionId: own.sessionId }),
  ).toMatchObject({
    items: [{ source: "github.issue-comment", body: "waiting", bodyLength: 7 }],
    nextCursor: null,
  });
});

test("reads a Run's outcome and settings without its credentials or internal state", async (t) => {
  const { env, operator, own, seed, call, secret, installationId } =
    await setup(t);
  const second = await seed(operator.id, 3);
  const first = await call("list_runs", { status: "failed", limit: 1 });
  const next = await call("list_runs", { limit: 1, cursor: first.nextCursor });
  expect(new Set([...first.items, ...next.items].map(({ id }) => id))).toEqual(
    new Set([own.runId, second.runId]),
  );
  for (const filter of [
    { sessionId: own.sessionId },
    { projectId: own.projectId },
  ])
    expect((await call("list_runs", filter)).items).toMatchObject([
      { id: own.runId },
    ]);

  const run = await call("get_run", { runId: own.runId });
  expect(run).toMatchObject({
    status: "failed",
    errorCode: "agent_failed",
    projectId: own.projectId,
    result: { kind: "completed" },
    settings: {
      engine: "codex",
      model: "gpt-5.5",
      effort: "high",
      routine: { id: own.routineId, revision: 1 },
      repository: { name: "owner/repo-1", defaultBranch: "main" },
      trigger: { kind: "github.issue-label", issueNumber: 12 },
      instructions: "Fix the issue",
    },
    origins: [{ source: "github.issue-label", deliveryId: "delivery-1" }],
    issueNotification: {
      desiredState: "failed",
      commentId: 55,
      delivered: false,
      attempts: 3,
    },
  });
  for (const hidden of [secret, String(installationId), "connectionId"])
    expect(JSON.stringify(run)).not.toContain(hidden);

  // Settings that cannot be read hide nothing else of the Run.
  await env.DB.prepare("UPDATE runs SET execution_context = ? WHERE id = ?")
    .bind(JSON.stringify({ credential: secret }), own.runId)
    .run();
  const unreadable = await call("get_run", { runId: own.runId });
  expect(unreadable).toMatchObject({ status: "failed", settings: null });
  expect(JSON.stringify(unreadable)).not.toContain(secret);
});

test("reads what a Run did in order, with the full output and how complete the record is", async (t) => {
  const { env, operator, call } = await setup(t);
  const admitted = await admitTrigger(env.DB, {
    source: "mcp-test",
    idempotencyKey: "delivery",
    ownerId: operator.id,
    concurrencyKey: "mcp-test",
    prompt: "Inspect",
    executionContext: '{"version":1,"engine":"fake"}',
    timeoutMs: 60_000,
  });
  const { runId } = admitted;
  const producerId = crypto.randomUUID();
  await registerDiagnosticProducer(env.DB, runId, producerId);
  const output = JSON.stringify({ output: "😀日本語".repeat(100) });
  const batchId = crypto.randomUUID();
  const record = (
    seq: number,
    spanId: string,
    name: "span.started" | "span.finished",
    body: string,
  ) => ({
    eventId: crypto.randomUUID(),
    spanId,
    seq,
    at: Date.now() + seq,
    name,
    attributes: {
      operation: "command" as const,
      ...(name === "span.finished" && {
        outcome: "failed" as const,
        exitCode: 1,
        durationMs: 7,
      }),
    },
    body,
  });
  await ingestDiagnostics(env.DB, env.RUN_ARTIFACTS, runId, producerId, {
    version: 1,
    batchId,
    producerId,
    records: [
      record(
        1,
        "one",
        "span.started",
        JSON.stringify({ command: "x".repeat(1500) }),
      ),
      record(2, "one", "span.finished", output),
      record(
        3,
        "two",
        "span.started",
        JSON.stringify({ command: "pnpm test" }),
      ),
    ],
  });

  const first = await call("get_run_log", { runId, limit: 1 });
  expect(first.capture).toMatchObject({ traceId: `run/${runId}`, dropped: 0 });
  expect(first.items).toMatchObject([
    {
      kind: "command",
      label: "x".repeat(1000),
      shortened: true,
      status: "failed",
      exitCode: 1,
      hasOutput: true,
    },
  ]);
  expect(
    await call("get_run_log", { runId, cursor: first.nextCursor }),
  ).toMatchObject({
    items: [{ label: "pnpm test", status: "running", shortened: false }],
    nextCursor: null,
  });
  const { itemId } = first.items[0];
  const start = await call("read_run_log_item", { itemId, limit: 31 });
  const rest = await call("read_run_log_item", {
    itemId,
    offset: start.nextOffset,
  });
  expect(start.text + rest.text).toBe(output);
  expect(
    (await call("read_run_log_item", { itemId, part: "input" })).text,
  ).toContain("x".repeat(1500));
  const running = `${runId}/two`;
  expect(await call("read_run_log_item", { itemId: running })).toEqual({
    state: "not_recorded",
  });
  await env.DB.prepare(
    "UPDATE session_activity_items SET body_expires_at = 1 WHERE id = ?",
  )
    .bind(itemId)
    .run();
  expect(await call("read_run_log_item", { itemId })).toEqual({
    state: "expired",
  });

  const traceId = `run/${runId}`;
  const events = await call("list_events", { traceId });
  expect(events.nextCursor).toBe(null);
  expect(
    events.items.filter(
      ({ artifactId }: { artifactId: string }) => artifactId === batchId,
    ),
  ).toHaveLength(3);
  expect((await call("list_artifacts", { traceId })).items).toMatchObject([
    { id: batchId },
  ]);
  const body = await call("read_diagnostic_artifact", {
    artifactId: batchId,
    limit: 31,
  });
  expect(body).toMatchObject({ state: "available", nextOffset: 31 });
  const key = await env.DB.prepare(
    "SELECT object_key FROM diagnostic_artifacts WHERE id = ?",
  )
    .bind(batchId)
    .first<string>("object_key");
  await env.RUN_ARTIFACTS.put(key!, "corrupt");
  expect(
    await call("read_diagnostic_artifact", { artifactId: batchId }),
  ).toEqual({ state: "unreadable" });
  await env.RUN_ARTIFACTS.delete(key!);
  expect(
    await call("read_diagnostic_artifact", { artifactId: batchId }),
  ).toEqual({ state: "unavailable" });
  await env.DB.prepare(
    "UPDATE diagnostic_artifacts SET expires_at = 1 WHERE id = ?",
  )
    .bind(batchId)
    .run();
  expect(
    await call("read_diagnostic_artifact", { artifactId: batchId }),
  ).toEqual({ state: "expired" });
});

test("reads one side of a log item when the file of the other is missing or damaged", async (t) => {
  const { env, own, call } = await setup(t);
  const add = async (side: "input" | "output") => {
    const artifactId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const key = `diagnostics/${artifactId}`;
    await env.RUN_ARTIFACTS.put(
      key,
      JSON.stringify({
        version: 1,
        batchId: artifactId,
        producerId: crypto.randomUUID(),
        records: [
          {
            eventId,
            spanId: "command",
            seq: 1,
            at: 1000,
            name: "output",
            attributes: {},
            body: `the ${side}`,
          },
        ],
      }),
    );
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO diagnostic_artifacts (id, trace_id, span_id, object_key, digest, bytes, expires_at) VALUES (?, ?, 'command', ?, 'digest', 10, ?)",
      ).bind(artifactId, own.traceId, key, Date.now() + 60_000),
      env.DB.prepare(
        `UPDATE session_activity_items SET ${side}_artifact = ?, ${side}_event = ? WHERE id = ?`,
      ).bind(artifactId, eventId, own.itemId),
    ]);
    return key;
  };
  const keys = { input: await add("input"), output: await add("output") };
  const read = (part: string) =>
    call("read_run_log_item", { itemId: own.itemId, part });
  for (const [broken, intact] of [
    ["input", "output"],
    ["output", "input"],
  ] as const) {
    const saved = await (await env.RUN_ARTIFACTS.get(keys[broken]))!.text();
    await env.RUN_ARTIFACTS.put(keys[broken], "corrupt");
    expect(await read(broken)).toEqual({ state: "unreadable" });
    expect(await read(intact)).toMatchObject({ text: `the ${intact}` });
    await env.RUN_ARTIFACTS.delete(keys[broken]);
    expect(await read(broken)).toEqual({ state: "unavailable" });
    expect(await read(intact)).toMatchObject({ text: `the ${intact}` });
    await env.RUN_ARTIFACTS.put(keys[broken], saved);
  }
});

test("pages events past the diagnostics reader's page size, and traces of a delivery", async (t) => {
  const { env, own, call } = await setup(t);
  await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 120)
    INSERT INTO diagnostic_events (event_id, trace_id, span_id, producer_id, occurred_at, received_at, name, attributes)
    SELECT 'extra/' || i, ?, 'span', 'runner', i, i, 'output', '{}' FROM n`)
    .bind(own.traceId)
    .run();
  const first = await call("list_events", { traceId: own.traceId });
  const next = await call("list_events", {
    traceId: own.traceId,
    cursor: first.nextCursor,
  });
  expect(first.items.length + next.items.length).toBe(121);
  expect(next.nextCursor).toBe(null);

  await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60)
    INSERT INTO diagnostic_traces (id, source, delivery_id, created_at, expires_at)
    SELECT 'request/' || i, 'webhook', 'delivery', 1, ? FROM n`)
    .bind(Date.now() + 60_000)
    .run();
  const deliveries = await call("list_traces", {
    source: "webhook",
    deliveryId: "delivery",
  });
  const older = await call("list_traces", {
    source: "webhook",
    cursor: deliveries.nextCursor,
  });
  expect(
    new Set([...deliveries.items, ...older.items].map(({ id }) => id)).size,
  ).toBe(60);
  expect(older.nextCursor).toBe(null);
});

test("reads files saved when a Run ended, and says why one cannot be read", async (t) => {
  const { env, own, call } = await setup(t);
  const read = (file: string) =>
    call("read_run_artifact", { runId: own.runId, file });
  expect(await read("result.json")).toEqual({ state: "unavailable" });
  await writeRunArtifacts(
    env.RUN_ARTIFACTS,
    own.runId,
    1500,
    { status: "succeeded" },
    [{ type: "job_started", at: 1000 }],
  );
  // The outcome in D1 is authoritative.
  expect(JSON.parse((await read("result.json")).text).result).toEqual({
    status: "failed",
    errorCode: "agent_failed",
  });
  expect(JSON.parse((await read("events.ndjson")).text)).toEqual({
    type: "job_started",
    at: 1000,
  });
  await env.RUN_ARTIFACTS.put(
    `tailos-api/v1/runs/${own.runId}/execution.json`,
    "invalid-json",
  );
  expect(await read("result.json")).toEqual({ state: "unreadable" });
  await env.DB.prepare("UPDATE runs SET status = 'running' WHERE id = ?")
    .bind(own.runId)
    .run();
  expect(await read("result.json")).toEqual({ state: "not_ready" });
});

test("shows the state of connections and keys, never a code or a key", async (t) => {
  const { env, operator, call, secret } = await setup(t);
  await env.DB.prepare(
    "INSERT INTO mcp_keys (id, owner_id, name, prefix, sha256, created_at, expires_at) VALUES ('key', ?, 'Laptop', ?, ?, 1, 2)",
  )
    .bind(operator.id, `prefix-${secret}`, `hash-${secret}`)
    .run();
  const names: string[] = [];
  const connected = inspectionStore({
    ...env,
    CREDENTIAL_ENCRYPTION_KEY: "key",
    CREDENTIALS: {
      getByName(name: string) {
        names.push(name);
        return {
          status: async () => ({ state: "pending", userCode: secret }),
          claudeStatus: async () => ({
            state: "connected",
            savedAt: 1,
            expiresAt: 2,
            expiry: "passed",
          }),
        };
      },
    },
  } as unknown as Bindings);
  const account = await call("get_account", {}, connected);
  expect(account).toMatchObject({
    connections: {
      codex: { state: "pending" },
      claude: { state: "connected", savedAt: 1, expiresAt: 2 },
    },
    mcpKeys: [{ name: "Laptop", createdAt: 1, expiresAt: 2 }],
  });
  expect(JSON.stringify(account)).not.toContain(secret);
  expect(names).toEqual([`codex/${operator.id}`, `claude/${operator.id}`]);
  expect(await call("get_account")).toMatchObject({
    connections: { codex: { state: "unavailable" } },
  });
});

test("explains a wrong cursor and hides why storage failed", async (t) => {
  const { env, call } = await setup(t);
  for (const cursor of ["bad!", "e30"])
    expect(await call("list_sessions", { cursor })).toEqual({
      error: "invalid_cursor",
    });
  const store = inspectionStore(env);
  expect(
    await call(
      "list_sessions",
      {},
      {
        ...store,
        sessions: {
          ...store.sessions,
          async list() {
            throw new Error("private-storage-value");
          },
        },
      },
    ),
  ).toEqual({ error: "read_failed", retryable: true });
});
