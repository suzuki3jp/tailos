import type { AgentEngine } from "@tailos/core/models";
import type { Routine, RoutineSettings, Schedule } from "@/entities/routine";

type Trigger = Routine["trigger"];
export type GithubEvent = Exclude<Trigger["type"], "schedule">;

/**
 * One Trigger as the edit form holds it. It keeps the GitHub and the schedule
 * values both, so switching its kind back and forth loses nothing.
 */
export type TriggerDraft = {
  kind: "github" | "schedule";
  event: GithubEvent;
  label: string;
  /** GitHub logins, separated by commas or spaces. */
  allowedActors: string;
  schedule: Schedule;
};

/**
 * A Routine as the edit form holds it. A Routine has one Trigger for now;
 * the form keeps a list so it can take more (issue #258).
 */
export type RoutineDraft = {
  name: string;
  prompt: string;
  engine: AgentEngine;
  model?: string;
  effort?: string;
  triggers: TriggerDraft[];
};

const defaultLabel = "tailos:run";

/** A schedule for a Routine that had none: hourly, in the browser's zone. */
function defaultSchedule(): Schedule {
  return {
    frequency: "hourly",
    minute: 0,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

function triggerDraft(trigger: Trigger, allowedActors: string[]): TriggerDraft {
  if (trigger.type === "schedule")
    return {
      kind: "schedule",
      event: "github.issue-label",
      label: defaultLabel,
      allowedActors: "",
      schedule: trigger.schedule,
    };
  return {
    kind: "github",
    event: trigger.type,
    label: trigger.type === "github.issue-label" ? trigger.label : defaultLabel,
    allowedActors: allowedActors.join(", "),
    schedule: defaultSchedule(),
  };
}

export function routineDraft(routine: Routine): RoutineDraft {
  return {
    name: routine.name,
    prompt: routine.prompt,
    engine: routine.engine,
    ...(routine.model !== undefined && { model: routine.model }),
    ...(routine.effort !== undefined && { effort: routine.effort }),
    triggers: [triggerDraft(routine.trigger, routine.allowedActors)],
  };
}

/**
 * A new Routine: nothing filled in, and what is chosen from a list at its
 * first choice.
 */
export function emptyRoutineDraft(): RoutineDraft {
  return {
    name: "",
    prompt: "",
    engine: "codex",
    triggers: [
      {
        kind: "github",
        event: "github.issue-label",
        label: "",
        allowedActors: "",
        schedule: defaultSchedule(),
      },
    ],
  };
}

export function parseActors(value: string) {
  return value.split(/[,\s]+/).filter(Boolean);
}

/**
 * Checks for a field the API trims: blank or spaces only is refused there,
 * so the form names the field instead of failing as a whole.
 */
export const requireText = (message: string) => (value: string) =>
  value.trim() === "" ? message : null;

/** GitHub Triggers need at least one login; commas and spaces alone are none. */
export function requireActors(value: string) {
  return parseActors(value).length === 0
    ? "Enter at least one GitHub login."
    : null;
}

function trigger(draft: TriggerDraft): Trigger {
  if (draft.kind === "schedule")
    return { version: 1, type: "schedule", schedule: draft.schedule };
  switch (draft.event) {
    case "github.issue-label":
      return { version: 1, type: draft.event, label: draft.label.trim() };
    case "github.issue-comment":
      return { version: 1, type: draft.event, command: "plan" };
    default:
      return { version: 1, type: draft.event };
  }
}

/**
 * The settings to save: the draft with what the form does not edit, whether
 * the Routine is enabled. Only the first Trigger is saved until a Routine
 * takes more.
 */
export function routineSettings(
  { enabled }: Pick<Routine, "enabled">,
  draft: RoutineDraft,
): RoutineSettings {
  const [first] = draft.triggers;
  if (!first) throw new Error("A Routine needs a Trigger.");
  return {
    name: draft.name.trim(),
    enabled,
    prompt: draft.prompt,
    engine: draft.engine,
    ...(draft.model !== undefined && { model: draft.model }),
    ...(draft.effort !== undefined && { effort: draft.effort }),
    trigger: trigger(first),
    allowedActors:
      first.kind === "schedule" ? [] : parseActors(first.allowedActors),
  };
}

/** Whether anything in `draft` differs from the form as it opened. */
export function isDraftChanged(initial: RoutineDraft, draft: RoutineDraft) {
  return JSON.stringify(sorted(initial)) !== JSON.stringify(sorted(draft));
}

/** Whether saving `draft` would change `routine`. */
export function isRoutineChanged(routine: Routine, draft: RoutineDraft) {
  const {
    id: _id,
    projectId: _p,
    revision: _r,
    deletedAt: _d,
    ...saved
  } = routine;
  return (
    JSON.stringify(sorted(saved)) !==
    JSON.stringify(sorted(routineSettings(routine, draft)))
  );
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, sorted(item)]),
  );
}
