import { expect, test } from "vitest";
import { requireLabels, type Routine } from "@/entities/routine";
import {
  emptyRoutineDraft,
  emptyTriggerDraft,
  isDraftChanged,
  isRoutineChanged,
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
  triggers: [
    {
      type: "github.issue-label",
      labels: ["tailos:run", "help wanted"],
      allowedActors: ["alice", "bob"],
    },
  ],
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

test("trims the name and splits labels by commas and allowed actors also by spaces", () => {
  const draft = routineDraft(routine);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  const settings = routineSettings(routine, {
    ...draft,
    name: "  Build  ",
    triggers: [
      {
        ...first,
        labels: " build, help wanted ,,build",
        allowedActors: "carol,dave  eve",
      },
    ],
  });
  expect(settings).toMatchObject({
    name: "Build",
    triggers: [
      {
        type: "github.issue-label",
        labels: ["build", "help wanted"],
        allowedActors: ["carol", "dave", "eve"],
      },
    ],
  });
});

test("switching to a schedule drops the allowed actors, and back restores them", () => {
  const draft = routineDraft(routine);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  const schedule = { ...first, kind: "schedule" as const };
  expect(
    routineSettings(routine, { ...draft, triggers: [schedule] }),
  ).toMatchObject({
    triggers: [
      { type: "schedule", schedule: { frequency: "hourly", minute: 0 } },
    ],
  });
  const back = { ...schedule, kind: "github" as const };
  expect(
    routineSettings(routine, { ...draft, triggers: [back] }),
  ).toMatchObject({ triggers: routine.triggers });
});

test("keeps the saved schedule and gives each GitHub event its own shape", () => {
  const scheduled: Routine = {
    ...routine,
    triggers: [
      {
        type: "schedule",
        schedule: { frequency: "daily", hour: 12, timeZone: "Asia/Tokyo" },
      },
    ],
  };
  const draft = routineDraft(scheduled);
  expect(isRoutineChanged(scheduled, draft)).toBe(false);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  const github = (event: typeof first.event) =>
    routineSettings(scheduled, {
      ...draft,
      triggers: [{ ...first, kind: "github", event, allowedActors: "alice" }],
    }).triggers;
  expect(github("github.issue-comment")).toEqual([
    { type: "github.issue-comment", allowedActors: ["alice"] },
  ]);
  expect(github("github.pr-opened")).toEqual([
    { type: "github.pr-opened", allowedActors: ["alice"] },
  ]);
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
  expect(requireLabels(" , ")).toBe("Enter at least one label.");
  expect(requireLabels(`build, ${"a".repeat(51)}`)).toBe(
    "Each label can have up to 50 characters.",
  );
  expect(requireLabels("build, help wanted")).toBeNull();
});

test("a new Routine starts blank, and is saved enabled with what was entered", () => {
  const blank = emptyRoutineDraft();
  const [first] = blank.triggers;
  if (!first) throw new Error("no trigger");
  expect(blank).toMatchObject({ name: "", prompt: "" });
  expect(first).toMatchObject({ labels: "", allowedActors: "" });
  expect(isDraftChanged(blank, emptyRoutineDraft())).toBe(false);

  const entered = {
    ...blank,
    name: "Build",
    prompt: "Implement the issue",
    triggers: [{ ...first, labels: "build", allowedActors: "alice" }],
  };
  expect(isDraftChanged(blank, entered)).toBe(true);
  expect(routineSettings({ enabled: true }, entered)).toEqual({
    name: "Build",
    enabled: true,
    prompt: "Implement the issue",
    engine: "codex",
    triggers: [
      {
        type: "github.issue-label",
        labels: ["build"],
        allowedActors: ["alice"],
      },
    ],
  });
});

test("adding and removing a Trigger is a change, and saves the rest as they were", () => {
  const draft = routineDraft(routine);
  const added = {
    ...draft,
    triggers: [
      ...draft.triggers,
      {
        ...emptyTriggerDraft(),
        event: "github.issue-comment" as const,
        allowedActors: "carol",
      },
    ],
  };
  expect(isRoutineChanged(routine, added)).toBe(true);
  expect(routineSettings(routine, added).triggers).toEqual([
    ...routine.triggers,
    { type: "github.issue-comment", allowedActors: ["carol"] },
  ]);
  const removed = { ...added, triggers: added.triggers.slice(0, 1) };
  expect(isRoutineChanged(routine, removed)).toBe(false);
});

test("preserves saved labels with commas when editing the prompt or adding labels", () => {
  const triggers = [
    {
      type: "github.issue-label" as const,
      labels: ["review, urgent", "path\\label"],
      allowedActors: ["alice"],
    },
  ];
  const saved = { ...routine, triggers };
  const draft = routineDraft(saved);
  expect(isRoutineChanged(saved, draft)).toBe(false);
  expect(
    routineSettings(saved, { ...draft, prompt: "Review this" }).triggers,
  ).toEqual(triggers);
  const [first] = draft.triggers;
  if (!first) throw new Error("no trigger");
  expect(
    routineSettings(saved, {
      ...draft,
      triggers: [{ ...first, labels: first.labels + ", build" }],
    }).triggers,
  ).toMatchObject([{ labels: ["review, urgent", "path\\label", "build"] }]);
});
