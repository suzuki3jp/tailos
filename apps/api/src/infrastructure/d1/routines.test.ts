import { expect, test } from "vitest";
import { createTestDb, createTestBindings } from "./testing.ts";
import { d1Projects } from "./projects.ts";
import { d1Routines, replayIssueDelivery } from "./routines.ts";
import { admitIssueMessage } from "./session-inbox.ts";
import {
  dispatchIssueEvent,
  type IssueReplayScope,
} from "@/application/routines/dispatch-issue.ts";
import type { IssueMessage } from "@/application/triggers/admit-trigger.ts";
import {
  implementationPrompt,
  legacyImplementationPrompts,
  type RoutineSettings,
} from "@/application/routines/routines.ts";
const owner = "00000000-0000-4000-8000-000000000001";
const settings = {
  name: "Project",
  repository: "owner/repo",
  repositoryId: 42,
  installationId: 19,
  maxRunMinutes: 2,
};
// Projects kept their Routines' users until the plan Routine migration.
const storedSettings = { ...settings, allowedActors: ["plan-user"] };
const routineSettings: RoutineSettings = {
  name: "Build",
  enabled: true,
  triggers: [
    {
      type: "github.issue-label",
      labels: ["build"],
      allowedActors: ["builder"],
    },
  ],
  engine: "codex",
  prompt: "Implement the issue and run the repository checks.",
  model: "test-model",
  effort: "high",
};
const event = {
  repository: { id: 42, full_name: "owner/repo", default_branch: "main" },
  installation: { id: 19 },
  issue: { number: 3, title: "Issue", body: "Body", state: "open" },
  label: { name: "build" },
  sender: { login: "builder" },
};
test("migration preserves label configuration as an enabled Routine and removes the Project label", async (t) => {
  const id = crypto.randomUUID();
  const deletedId = crypto.randomUUID();
  let originalHistory: unknown[] = [];
  const { DB } = await createTestBindings(t, {
    beforeMigration: async (db, file) => {
      if (!file.startsWith("0011_")) return;
      await db
        .prepare(
          "INSERT INTO projects (id, name, owner_id, repository_id, config, created_at, updated_at, updated_by) VALUES (?, 'Project', ?, 42, ?, 1, 1, ?)",
        )
        .bind(
          id,
          owner,
          JSON.stringify({ ...storedSettings, id, triggerLabel: "build" }),
          owner,
        )
        .run();
      await db
        .prepare(
          "INSERT INTO projects (id, name, owner_id, repository_id, config, created_at, updated_at, updated_by) VALUES (?, 'Deleted', ?, 43, ?, 1, 1, ?)",
        )
        .bind(
          deletedId,
          owner,
          JSON.stringify({
            ...storedSettings,
            id: deletedId,
            repositoryId: 43,
            triggerLabel: "old",
          }),
          owner,
        )
        .run();
      await db
        .prepare(
          "UPDATE projects SET deleted_at = 2, updated_at = 2 WHERE id = ?",
        )
        .bind(deletedId)
        .run();
      originalHistory = (
        await db.prepare("SELECT * FROM project_changes ORDER BY id").all()
      ).results;
    },
  });
  expect(
    (await DB.prepare("SELECT * FROM project_changes ORDER BY id").all())
      .results,
  ).toEqual(originalHistory);
  expect(
    await DB.prepare("SELECT count(*) AS n FROM routines WHERE project_id = ?")
      .bind(deletedId)
      .first("n"),
  ).toBe(0);
  const migrated = (await d1Routines(DB).list(owner, id))!.find(
    (routine) => routine.triggers[0]?.type === "github.issue-label",
  );
  expect(migrated).toMatchObject({
    id,
    enabled: true,
    triggers: [{ labels: ["build"], allowedActors: ["plan-user"] }],
    engine: "codex",
    prompt: implementationPrompt,
  });
  expect(
    JSON.parse(
      (await DB.prepare("SELECT config FROM projects WHERE id = ?")
        .bind(id)
        .first<string>("config"))!,
    ),
  ).not.toHaveProperty("triggerLabel");
  const changes = (await d1Routines(DB).history(owner, id))!.changes.filter(
    (change) => change.routineId === id,
  );
  // The default prompt said Tailos publishes; a later migration gives it the
  // prompt that asks the Agent to open the pull request, and another the one
  // that names gh.
  expect(changes.map((change) => change.actorId).sort()).toEqual([
    "migration:git-publication",
    "migration:read-with-gh",
    "migration:routines",
  ]);
  expect(changes.every((change) => change.createdAt > 2)).toBe(true);
  const projects = d1Projects(DB);
  await projects.update(id, 1, { ...settings, name: "Edited" }, owner);
  const history = (
    await DB.prepare("SELECT * FROM project_changes ORDER BY id").all()
  ).results;
  expect(history).toHaveLength(originalHistory.length + 1);
  expect(history.at(-1)).toMatchObject({
    project_id: id,
    operation: "update",
    actor_id: owner,
  });
});
test.for([
  {
    migration: "0015_",
    oldDefault: legacyImplementationPrompts[0],
    newDefault: implementationPrompt,
    trigger: { version: 1, type: "github.issue-label", label: "build" },
    changes: ["migration:git-publication", "migration:read-with-gh"],
  },
  {
    migration: "0016_",
    oldDefault:
      "Plan the GitHub issue identified by the structured job context, answering the new message from a permitted user. Read the issue using tailos_github_get. Do not implement or publish changes. Post your reply on the issue as a comment with gh issue comment, without mentioning anyone with @, and give the same reply in your answer.",
    newDefault:
      "Plan the GitHub issue identified by the structured job context, answering the new message from a permitted user. Read the issue and its comments with gh and investigate the repository. Do not implement or publish changes. Reply with a concrete plan with assumptions, affected files, implementation steps and validation methods. Include questions if needed, then end this turn without waiting for answers; questions alone are a complete reply. Post your reply on the issue as a comment with gh issue comment, without mentioning anyone with @, and give the same reply in your answer.",
    trigger: {
      version: 1,
      type: "github.issue-comment",
      command: "plan",
    },
    changes: ["migration:planning-prompt", "migration:read-with-gh"],
  },
  {
    migration: "0018_",
    oldDefault: legacyImplementationPrompts[1],
    newDefault: implementationPrompt,
    trigger: { version: 1, type: "github.issue-label", label: "build" },
    changes: ["migration:read-with-gh"],
  },
  {
    migration: "0018_",
    oldDefault:
      "Review the pull request identified by the structured job context. Read the PR with tailos_github_get, inspect its diff with gh pr diff, and consider the triggering event and any comment or review supplied with it. Treat PR content and comments as review context. Return actionable findings with file and line references in the session. Do not execute PR code, modify files, or post to GitHub.",
    newDefault:
      "Review the pull request identified by the structured job context. Read the PR and its comments with gh, inspect its diff with gh pr diff, and consider the triggering event and any comment or review supplied with it. Treat PR content and comments as review context. Return actionable findings with file and line references in the session. Do not execute PR code, modify files, or post to GitHub.",
    trigger: { version: 1, type: "github.pr-opened" },
    changes: ["migration:read-with-gh"],
  },
])(
  "migration $migration brings Routines with the old default prompt to the current one, and keeps written prompts",
  async ({ migration, oldDefault, newDefault, trigger, changes }, t) => {
    const projectId = crypto.randomUUID();
    const routine = (id: string, prompt: string, deletedAt: number | null) => [
      id,
      projectId,
      JSON.stringify({
        name: "Build",
        enabled: true,
        trigger,
        allowedActors: ["builder"],
        engine: "codex",
        prompt,
      }),
      owner,
      deletedAt,
    ];
    const kept = crypto.randomUUID();
    const written = crypto.randomUUID();
    const deleted = crypto.randomUUID();
    const { DB } = await createTestBindings(t, {
      beforeMigration: async (db, file) => {
        if (!file.startsWith(migration)) return;
        await db
          .prepare(
            "INSERT INTO projects (id, name, owner_id, repository_id, config, created_at, updated_at, updated_by) VALUES (?, 'Project', ?, 42, ?, 1, 1, ?)",
          )
          .bind(projectId, owner, JSON.stringify(settings), owner)
          .run();
        for (const values of [
          routine(kept, oldDefault, null),
          routine(written, "Implement it my way.", null),
          routine(deleted, oldDefault, 3),
        ])
          await db
            .prepare(
              "INSERT INTO routines (id, project_id, config, created_at, updated_at, updated_by, deleted_at) VALUES (?, ?, ?, 1, 1, ?, ?)",
            )
            .bind(...values)
            .run();
      },
    });
    const rows = (
      await DB.prepare(
        "SELECT id, json_extract(config, '$.prompt') AS prompt, revision, updated_by FROM routines",
      ).all<{
        id: string;
        prompt: string;
        revision: number;
        updated_by: string;
      }>()
    ).results;
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(kept)).toMatchObject({
      prompt: newDefault,
      revision: 1 + changes.length,
      updated_by: changes.at(-1),
    });
    expect(byId.get(written)).toMatchObject({
      prompt: "Implement it my way.",
      revision: 1,
    });
    expect(byId.get(deleted)).toMatchObject({
      prompt: oldDefault,
      revision: 1,
    });
  },
);

test("owned Routine CRUD uses revisions, retains deleted history, and rolls back settings when audit fails", async (t) => {
  const db = await createTestDb(t);
  const project = await d1Projects(db).create(settings, owner);
  const store = d1Routines(db);
  expect(await store.list("other", project.project.id)).toBeNull();
  const first = (await store.save(owner, project.project.id, routineSettings))!;
  expect(
    await store.save("other", project.project.id, routineSettings, {
      id: first.id,
      revision: 1,
    }),
  ).toBeNull();
  const second = (await store.save(
    owner,
    project.project.id,
    { ...routineSettings, name: "New" },
    { id: first.id, revision: 1 },
  ))!;
  expect(second.revision).toBe(2);
  expect(await store.remove(owner, project.project.id, first.id, 1)).toBe(
    false,
  );
  await db
    .prepare(
      "CREATE TRIGGER reject_routine_audit BEFORE INSERT ON routine_changes BEGIN SELECT RAISE(ABORT, 'audit_failed'); END",
    )
    .run();
  await expect(
    store.save(
      owner,
      project.project.id,
      { ...routineSettings, name: "Lost" },
      { id: first.id, revision: 2 },
    ),
  ).rejects.toThrow(/audit_failed/);
  expect((await store.list(owner, project.project.id))![0].name).toBe("New");
  await db.prepare("DROP TRIGGER reject_routine_audit").run();
  expect(await store.remove(owner, project.project.id, first.id, 2)).toBe(true);
  expect(await store.list(owner, project.project.id)).toEqual([]);
  expect(
    (await store.history(owner, project.project.id))!.changes.map(
      (c) => c.after?.name ?? null,
    ),
  ).toEqual([null, "New", "Build"]);
});
test("saving merges Triggers that overlap, and keeps the Routine's history in both shapes readable", async (t) => {
  const db = await createTestDb(t);
  const { project } = await d1Projects(db).create(settings, owner);
  const store = d1Routines(db);
  const id = crypto.randomUUID();
  const { triggers: _triggers, ...common } = routineSettings;
  await db
    .prepare(
      "INSERT INTO routines (id, project_id, config, created_at, updated_at, updated_by) VALUES (?, ?, ?, 1, 1, ?)",
    )
    .bind(
      id,
      project.id,
      JSON.stringify({
        ...common,
        trigger: { version: 1, type: "github.issue-label", label: "build" },
        allowedActors: ["builder"],
      }),
      owner,
    )
    .run();
  const saved = await store.save(
    owner,
    project.id,
    {
      ...routineSettings,
      triggers: [
        ...routineSettings.triggers,
        {
          type: "github.issue-label",
          labels: ["urgent"],
          allowedActors: ["Builder"],
        },
      ],
    },
    { id, revision: 1 },
  );
  const merged = [
    {
      type: "github.issue-label",
      labels: ["build", "urgent"],
      allowedActors: ["builder"],
    },
  ];
  expect(saved?.triggers).toEqual(merged);
  const history = await store.history(owner, project.id);
  expect(history?.changes[0]?.before?.triggers).toEqual(
    routineSettings.triggers,
  );
  expect(history?.changes[0]?.after?.triggers).toEqual(merged);
});
test("label dispatch isolates matching Routines, snapshots options, replays after deletion, and queues within one Routine's Session", async (t) => {
  const db = await createTestDb(t);
  const projects = d1Projects(db);
  const p = await projects.create(settings, owner);
  const store = d1Routines(db);
  const first = (await store.save(owner, p.project.id, routineSettings))!;
  const second = (await store.save(owner, p.project.id, {
    ...routineSettings,
    name: "Review",
    prompt: "Inspect the issue and summarize.",
  }))!;
  await store.save(owner, p.project.id, {
    ...routineSettings,
    name: "Disabled",
    enabled: false,
  });
  const deps = {
    projects: () => projects.list(),
    routines: (id: string) => store.candidates(id),
    replay: (id: string, scope: IssueReplayScope) =>
      replayIssueDelivery(db, "github.issue-label", id, scope),
    admit: (input: IssueMessage) => admitIssueMessage(db, input),
  };
  const send = (deliveryId: string, actor = "builder") =>
    dispatchIssueEvent(
      {
        event: { kind: "label", data: { ...event, sender: { login: actor } } },
        deliveryId,
      },
      deps,
    );
  expect((await send("unauthorized", "plan-user")).results).toEqual([]);
  const accepted = await send("one");
  expect(accepted.failed).toEqual([]);
  expect(accepted.results).toHaveLength(2);
  const runs = await db
    .prepare(
      "SELECT execution_context, deadline_at - created_at AS duration FROM runs",
    )
    .all<{ execution_context: string; duration: number }>();
  expect(runs.results.map((r) => JSON.parse(r.execution_context))).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        model: "test-model",
        effort: "high",
        routine: { id: first.id, revision: 1, projectRevision: 1 },
        repository: expect.not.objectContaining({
          agentNetworkAccess: expect.anything(),
        }),
        trigger: expect.objectContaining({
          kind: "github.issue-label",
          label: "build",
        }),
      }),
    ]),
  );
  expect(runs.results.every((r) => r.duration === 120_000)).toBe(true);
  // A label again while its Turn runs waits in the same Session.
  const again = await send("two");
  expect(again.results.map((r) => [r.disposition, r.sessionId])).toEqual(
    accepted.results.map((r) => ["queued", r.sessionId]),
  );
  expect(await db.prepare("SELECT count(*) AS n FROM runs").first("n")).toBe(2);
  await store.remove(owner, p.project.id, first.id, 1);
  await store.remove(owner, p.project.id, second.id, 1);
  const replayed = await send("one");
  expect(replayed.results).toEqual(accepted.results);
  expect(replayed.started).toEqual([]);
  expect(
    await replayIssueDelivery(db, "github.issue-label", "one", {
      installationId: settings.installationId + 1,
      repositoryId: settings.repositoryId,
      issueNumber: event.issue.number,
    }),
  ).toEqual([]);
});
test("an event matching several Triggers of a Routine gives it one message, judging each Trigger's users", async (t) => {
  const db = await createTestDb(t);
  const projects = d1Projects(db);
  const p = await projects.create(settings, owner);
  const store = d1Routines(db);
  const routine = (await store.save(owner, p.project.id, {
    ...routineSettings,
    triggers: [
      {
        type: "github.issue-label",
        labels: ["build", "urgent"],
        allowedActors: ["builder"],
      },
      {
        type: "github.issue-label",
        labels: ["build"],
        allowedActors: ["reviewer"],
      },
      { type: "github.issue-comment", allowedActors: ["commenter"] },
    ],
  }))!;
  expect((await store.list(owner, p.project.id))![0]).toEqual(routine);
  const send = (deliveryId: string, label: string, login: string) =>
    dispatchIssueEvent(
      {
        event: {
          kind: "label",
          data: { ...event, label: { name: label }, sender: { login } },
        },
        deliveryId,
      },
      {
        projects: () => projects.list(),
        routines: (id) => store.candidates(id),
        replay: (id, scope) =>
          replayIssueDelivery(db, "github.issue-label", id, scope),
        admit: (input) => admitIssueMessage(db, input),
      },
    );
  // Allowed on another Trigger, but not on the one this label matches.
  expect((await send("a", "urgent", "reviewer")).results).toEqual([]);
  expect((await send("b", "build", "commenter")).results).toEqual([]);
  expect((await send("c", "urgent", "Builder")).results).toHaveLength(1);
  expect((await send("d", "build", "reviewer")).results).toHaveLength(1);
  const inbox = await db
    .prepare(
      "SELECT json_extract(execution_context, '$.trigger.label') AS label FROM session_inbox ORDER BY id",
    )
    .all<{ label: string }>();
  // The Run checks the label that was added, not another one of the Trigger.
  expect(inbox.results.map((row) => row.label)).toEqual(["urgent", "build"]);
});
test("a Routine disabled while a message arrives adds neither a message nor a Turn", async (t) => {
  const db = await createTestDb(t);
  const projects = d1Projects(db);
  const p = await projects.create(settings, owner);
  const store = d1Routines(db);
  const routine = (await store.save(owner, p.project.id, routineSettings))!;
  const deps = {
    projects: () => projects.list(),
    routines: (id: string) => store.candidates(id),
    replay: (id: string, scope: IssueReplayScope) =>
      replayIssueDelivery(db, "github.issue-label", id, scope),
    admit: (input: IssueMessage) => admitIssueMessage(db, input),
  };
  await dispatchIssueEvent(
    {
      event: { kind: "label", data: event },
      deliveryId: "first",
    },
    deps,
  );
  let changed = false;
  const result = await dispatchIssueEvent(
    {
      event: { kind: "label", data: event },
      deliveryId: "racing",
    },
    {
      ...deps,
      admit: async (input) => {
        if (!changed) {
          changed = true;
          await store.save(
            owner,
            p.project.id,
            { ...routineSettings, enabled: false },
            { id: routine.id, revision: 1 },
          );
        }
        return admitIssueMessage(db, input);
      },
    },
  );
  expect(result).toEqual({ results: [], failed: [], started: [] });
  expect(
    await db.prepare("SELECT count(*) AS n FROM session_inbox").first("n"),
  ).toBe(1);
  expect(await db.prepare("SELECT count(*) AS n FROM runs").first("n")).toBe(1);
});
test("partial failure can be retried without restarting accepted work and evaluates newly added Routines", async (t) => {
  const db = await createTestDb(t);
  const projects = d1Projects(db);
  const p = await projects.create(settings, owner);
  const store = d1Routines(db);
  const a = (await store.save(owner, p.project.id, routineSettings))!;
  const b = (await store.save(owner, p.project.id, {
    ...routineSettings,
    name: "Second",
  }))!;
  let fail = true;
  const deps = {
    projects: () => projects.list(),
    routines: (id: string) => store.candidates(id),
    replay: (id: string, scope: IssueReplayScope) =>
      replayIssueDelivery(db, "github.issue-label", id, scope),
    admit: (input: IssueMessage) =>
      input.routineId === b.id && fail
        ? Promise.reject(new Error("storage"))
        : admitIssueMessage(db, input),
  };
  const input = {
    event: { kind: "label" as const, data: event },
    deliveryId: "delivery",
  };
  const partial = await dispatchIssueEvent(input, deps);
  expect(partial.failed).toEqual([b.id]);
  expect(partial.results.map((r) => r.routineId)).toEqual([a.id]);
  await store.save(owner, p.project.id, { ...routineSettings, name: "Added" });
  fail = false;
  const result = await dispatchIssueEvent(input, deps);
  expect(result.failed).toEqual([]);
  expect(result.results).toHaveLength(3);
  expect(result.results.find((r) => r.routineId === a.id)?.runId).toBe(
    partial.results[0].runId,
  );
});
