import { expect, test, vi } from "vitest";
import { dispatchScheduledRoutines } from "@/application/routines/dispatch-scheduled.ts";
import type { RoutineSettings } from "@/application/routines/routines.ts";
import { agentConnectionId } from "@/application/auth/agent-connection.ts";
import { createTestDb } from "./testing.ts";
import { d1Projects } from "./projects.ts";
import { d1Routines, scheduledRoutineCandidates } from "./routines.ts";
import { d1Sessions } from "./sessions.ts";
import { admitTrigger } from "./trigger-admission.ts";

test("starts a new Session for each scheduled occurrence and lists it under its Routine", async (t) => {
  const db = await createTestDb(t);
  const owner = crypto.randomUUID();
  const projects = d1Projects(db);
  const { project } = await projects.create(
    {
      name: "Project",
      repository: "owner/repo",
      repositoryId: 42,
      installationId: 19,
      maxRunMinutes: 2,
    },
    owner,
  );
  const settings: RoutineSettings = {
    name: "Hourly check",
    enabled: true,
    triggers: [
      {
        type: "schedule",
        schedule: { frequency: "hourly", minute: 15, timeZone: "UTC" },
      },
    ],
    engine: "codex",
    prompt: "Summarize repository activity.",
  };
  const routines = d1Routines(db);
  const routine = (await routines.save(owner, project.id, settings))!;
  await routines.save(owner, project.id, { ...settings, enabled: false });
  const scheduledAt =
    Math.floor(Date.now() / 3_600_000 + 1) * 3_600_000 + 15 * 60_000;
  const start = vi.fn(async (_runId: string) => {});
  const deps = {
    candidates: (at: number) => scheduledRoutineCandidates(db, at),
    projects: () => projects.list(),
    defaultBranch: async () => "main",
    admit: (input: Parameters<typeof admitTrigger>[1]) =>
      admitTrigger(db, input),
    start,
  };
  await dispatchScheduledRoutines(scheduledAt - 60_000, deps);
  expect(start).not.toHaveBeenCalled();
  await Promise.all([
    dispatchScheduledRoutines(scheduledAt, deps),
    dispatchScheduledRoutines(scheduledAt, deps),
  ]);
  await dispatchScheduledRoutines(scheduledAt + 3_600_000, deps);

  expect(start).toHaveBeenCalledTimes(2);
  expect(new Set(start.mock.calls.map(([id]) => id)).size).toBe(2);
  const rows = await d1Sessions(db).list(
    owner,
    10,
    undefined,
    project.id,
    routine.id,
  );
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => row.title)).toEqual([routine.name, routine.name]);
  expect(
    await d1Sessions(db).list(
      "another-owner",
      10,
      undefined,
      project.id,
      routine.id,
    ),
  ).toEqual([]);
  const runs = await db
    .prepare("SELECT execution_context FROM runs")
    .all<{ execution_context: string }>();
  expect(
    runs.results.map(({ execution_context }) => JSON.parse(execution_context)),
  ).toEqual(
    expect.arrayContaining(
      [scheduledAt, scheduledAt + 3_600_000].map((at) =>
        expect.objectContaining({
          trigger: { kind: "schedule", scheduledAt: at },
          connectionId: agentConnectionId("codex", owner),
          routine: expect.objectContaining({
            id: routine.id,
            revision: routine.revision,
          }),
        }),
      ),
    ),
  );

  start.mockClear();
  await dispatchScheduledRoutines(scheduledAt + 7_200_000, {
    ...deps,
    defaultBranch: async () => {
      await routines.save(
        owner,
        project.id,
        { ...settings, enabled: false },
        routine,
      );
      return "main";
    },
  });
  expect(start).not.toHaveBeenCalled();
  expect(
    await d1Sessions(db).list(owner, 10, undefined, project.id, routine.id),
  ).toHaveLength(2);
});

test("a Routine with several schedules starts once when more than one is due", async (t) => {
  const db = await createTestDb(t);
  const owner = crypto.randomUUID();
  const projects = d1Projects(db);
  const { project } = await projects.create(
    {
      name: "Project",
      repository: "owner/repo",
      repositoryId: 42,
      installationId: 19,
      maxRunMinutes: 2,
    },
    owner,
  );
  await d1Routines(db).save(owner, project.id, {
    name: "Checks",
    enabled: true,
    triggers: [
      { type: "github.issue-comment", allowedActors: ["alice"] },
      {
        type: "schedule",
        schedule: { frequency: "hourly", minute: 0, timeZone: "UTC" },
      },
      {
        type: "schedule",
        schedule: { frequency: "daily", hour: 9, timeZone: "UTC" },
      },
    ],
    engine: "codex",
    prompt: "Summarize repository activity.",
  });
  const day = 24 * 3_600_000;
  const nine = Math.floor(Date.now() / day + 1) * day + 9 * 3_600_000;
  const start = vi.fn(async (_runId: string) => {});
  const dispatch = (at: number) =>
    dispatchScheduledRoutines(at, {
      candidates: (scheduledAt) => scheduledRoutineCandidates(db, scheduledAt),
      projects: () => projects.list(),
      defaultBranch: async () => "main",
      admit: (input) => admitTrigger(db, input),
      start,
    });
  await dispatch(nine);
  expect(start).toHaveBeenCalledTimes(1);
  await dispatch(nine + 30 * 60_000);
  expect(start).toHaveBeenCalledTimes(1);
  await dispatch(nine + 3_600_000);
  expect(start).toHaveBeenCalledTimes(2);
});
