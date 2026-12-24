import { expect, test } from "vitest";
import type { Routine } from "@/entities/routine";
import {
  emptyRoutineDraft,
  isDraftChanged,
  isRoutineChanged,
  parseActors,
  requireActors,
  requireText,
  routineDraft,
  routineSettings,
} from "./routine-form";

const routine: Routine = {
  id: "00000000-0000-4000-8000-000000000002",
  projectId: "00000000-0000-4000-8000-000000000001",
  revision: 3,
  deletedAt: null,
  name: "Implement Issue",
  enabled: true,
  trigger: { version: 1, type: "github.issue-label", label: "tailos:run" },
  allowedActors: ["alice", "bob"],
  prompt: "Implement the issue",
  engine: "codex",
  model: "gpt-6.1-sol",
  effort: "high",
};

test("saves an unedited Routine as it is, keeping whether it is enabled", () => {
  const draft = routineDraft(routine);
  expect(draft.triggers).toHaveLength(1);
  expect(draft.triggers[0]?.allowedActors).toBe("alice, bob");
  const {
    id: _id,
    projectId: _p,
    revision: _r,
    deletedAt: _d,
    ...saved
  } = routine;
  expect(routineSettings(routine, draft)).toEqual(saved);
  expect(isRoutineChanged(routine, draft)).toBe(false);
});

test("trims the name and label and splits the allowed actors", () => {
  const draft = routineDraft(routine);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  const settings = routineSettings(routine, {
    ...draft,
    name: "  Build  ",
    triggers: [
      { ...first, label: " build ", allowedActors: "carol,dave  eve" },
    ],
  });
  expect(settings).toMatchObject({
    name: "Build",
    trigger: { type: "github.issue-label", label: "build" },
    allowedActors: ["carol", "dave", "eve"],
  });
  expect(parseActors(" , ")).toEqual([]);
});

test("switching to a schedule drops the allowed actors, and back restores them", () => {
  const draft = routineDraft(routine);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  const schedule = { ...first, kind: "schedule" as const };
  expect(
    routineSettings(routine, { ...draft, triggers: [schedule] }),
  ).toMatchObject({
    trigger: { type: "schedule", schedule: { frequency: "hourly", minute: 0 } },
    allowedActors: [],
  });
  const back = { ...schedule, kind: "github" as const };
  expect(
    routineSettings(routine, { ...draft, triggers: [back] }),
  ).toMatchObject({
    trigger: { type: "github.issue-label", label: "tailos:run" },
    allowedActors: ["alice", "bob"],
  });
});

test("keeps the saved schedule and gives each GitHub event its own shape", () => {
  const scheduled: Routine = {
    ...routine,
    trigger: {
      version: 1,
      type: "schedule",
      schedule: { frequency: "daily", hour: 12, timeZone: "Asia/Tokyo" },
    },
    allowedActors: [],
  };
  const draft = routineDraft(scheduled);
  expect(isRoutineChanged(scheduled, draft)).toBe(false);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  const github = (event: typeof first.event) =>
    routineSettings(scheduled, {
      ...draft,
      triggers: [{ ...first, kind: "github", event, allowedActors: "alice" }],
    }).trigger;
  expect(github("github.issue-comment")).toEqual({
    version: 1,
    type: "github.issue-comment",
    command: "plan",
  });
  expect(github("github.pr-opened")).toEqual({
    version: 1,
    type: "github.pr-opened",
  });
});

test("notices a change of model or effort", () => {
  const draft = routineDraft(routine);
  expect(isRoutineChanged(routine, { ...draft, effort: undefined })).toBe(true);
});

test("refuses blank names and labels and allowed actors without a login", () => {
  const name = requireText("Enter a name.");
  expect(name("  ")).toBe("Enter a name.");
  expect(name(" Build ")).toBeNull();
  expect(requireActors(" , ")).toBe("Enter at least one GitHub login.");
  expect(requireActors("alice, ")).toBeNull();
});

test("a new Routine starts blank, and is saved enabled with what was entered", () => {
  const blank = emptyRoutineDraft();
  const [first] = blank.triggers;
  if (!first) throw new Error("no trigger");
  expect(blank).toMatchObject({ name: "", prompt: "" });
  expect(first).toMatchObject({ label: "", allowedActors: "" });
  expect(isDraftChanged(blank, emptyRoutineDraft())).toBe(false);

  const entered = {
    ...blank,
    name: "Build",
    prompt: "Implement the issue",
    triggers: [{ ...first, label: "build", allowedActors: "alice" }],
  };
  expect(isDraftChanged(blank, entered)).toBe(true);
  expect(routineSettings({ enabled: true }, entered)).toEqual({
    name: "Build",
    enabled: true,
    prompt: "Implement the issue",
    engine: "codex",
    trigger: { version: 1, type: "github.issue-label", label: "build" },
    allowedActors: ["alice"],
  });
});
