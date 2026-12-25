import type { AgentEngine } from "@tailos/core/models";
import {
  defaultSchedule,
  parseActors,
  type Routine,
  type RoutineSettings,
  type RoutineTrigger,
  type Schedule,
} from "@/entities/routine";

export type GithubEvent = Exclude<RoutineTrigger["type"], "schedule">;

/** The most Triggers the API accepts for one Routine. */
export const maxTriggers = 10;

/**
 * One Trigger as the edit form holds it. It keeps the GitHub and the schedule
 * values both, so switching its kind back and forth loses nothing.
 */
export type TriggerDraft = {
  /** Tells the form's Triggers apart; it is not saved. */
  id: string;
  kind: "github" | "schedule";
  event: GithubEvent;
  /** Labels, separated by commas. */
  labels: string;
  savedLabels?: readonly string[];
  /** GitHub logins, separated by commas or spaces. */
  allowedActors: string;
  schedule: Schedule;
};

/** A Routine as the form holds it. */
export type RoutineDraft = {
  name: string;
  prompt: string;
  engine: AgentEngine;
  model?: string;
  effort?: string;
  triggers: TriggerDraft[];
};

const defaultLabel = "tailos:run";

/** A Trigger with nothing filled in, and its lists at their first choice. */
export function emptyTriggerDraft(): TriggerDraft {
  return {
    id: crypto.randomUUID(),
    kind: "github",
    event: "github.issue-label",
    labels: "",
    allowedActors: "",
    schedule: defaultSchedule(),
  };
}

function triggerDraft(trigger: RoutineTrigger): TriggerDraft {
  if (trigger.type === "schedule")
    return {
      id: crypto.randomUUID(),
      kind: "schedule",
      event: "github.issue-label",
      labels: defaultLabel,
      allowedActors: "",
      schedule: trigger.schedule,
    };
  return {
    id: crypto.randomUUID(),
    kind: "github",
    event: trigger.type,
    labels:
      trigger.type === "github.issue-label"
        ? formatLabels(trigger.labels)
        : defaultLabel,
    ...(trigger.type === "github.issue-label" && {
      savedLabels: trigger.labels,
    }),
    allowedActors: trigger.allowedActors.join(", "),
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
    triggers: routine.triggers.map(triggerDraft),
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
    triggers: [emptyTriggerDraft()],
  };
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

function formatLabels(labels: readonly string[]) {
  return labels.map((label) => label.replace(/[,\\]/g, "\\$&")).join(", ");
}

export function draftLabels(draft: TriggerDraft) {
  if (draft.savedLabels && draft.labels === formatLabels(draft.savedLabels))
    return [...draft.savedLabels];
  // A backslash escapes a literal comma or backslash inside a label.
  const tokens = draft.labels.match(/(?:\\[,\\]|[^,\\]|\\)+/g) ?? [];
  return [
    ...new Set(
      tokens
        .map((token) => token.trim().replace(/\\([,\\])/g, "$1"))
        .filter(Boolean),
    ),
  ];
}

function trigger(draft: TriggerDraft): RoutineTrigger {
  if (draft.kind === "schedule")
    return { type: "schedule", schedule: draft.schedule };
  const allowedActors = parseActors(draft.allowedActors);
  return draft.event === "github.issue-label"
    ? { type: draft.event, labels: draftLabels(draft), allowedActors }
    : { type: draft.event, allowedActors };
}

/**
 * The settings to save: the draft with what the form does not edit, whether
 * the Routine is enabled.
 */
export function routineSettings(
  { enabled }: Pick<Routine, "enabled">,
  draft: RoutineDraft,
): RoutineSettings {
  return {
    name: draft.name.trim(),
    enabled,
    prompt: draft.prompt,
    engine: draft.engine,
    ...(draft.model !== undefined && { model: draft.model }),
    ...(draft.effort !== undefined && { effort: draft.effort }),
    triggers: draft.triggers.map(trigger),
  };
}

/** Whether anything in `draft` differs from the form as it opened. */
export function isDraftChanged(initial: RoutineDraft, draft: RoutineDraft) {
  const content = ({ triggers, ...rest }: RoutineDraft) =>
    JSON.stringify(
      sorted({
        ...rest,
        triggers: triggers.map(({ id: _id, ...item }) => item),
      }),
    );
  return content(initial) !== content(draft);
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
