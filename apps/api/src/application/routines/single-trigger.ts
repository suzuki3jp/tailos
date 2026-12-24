import * as v from "valibot";
import { pullRequestTriggerTypes } from "@tailos/core/runner";
import {
  label,
  routineFields,
  routineRevision,
  routineSettings,
  type RoutineSettings,
  type RoutineTrigger,
} from "./routines.ts";
import { schedule } from "./schedule.ts";

/**
 * The shape of a Routine from when it had exactly one Trigger, with one label
 * and its users beside it. Rows and history saved then still have it, and the
 * API speaks it until the Web can edit several Triggers.
 */
const version = v.literal(1);
const singleTrigger = v.variant("type", [
  v.strictObject({ version, type: v.literal("github.issue-label"), label }),
  // Saved while only `@tailos plan` started a Routine, a comment Trigger still
  // carries its command, which is dropped as it is read.
  v.object({ version, type: v.literal("github.issue-comment") }),
  v.strictObject({ version, type: v.picklist(pullRequestTriggerTypes) }),
  v.strictObject({ version, type: v.literal("schedule"), schedule }),
]);
const fields = {
  ...routineFields,
  trigger: singleTrigger,
  allowedActors: v.pipe(v.array(v.string()), v.maxLength(100)),
};
const settingsObject = v.strictObject(fields);
const checkActors = ({
  trigger,
  allowedActors,
}: v.InferOutput<typeof settingsObject>) =>
  trigger.type === "schedule"
    ? allowedActors.length === 0
    : allowedActors.length > 0;
export const singleTriggerSettings = v.pipe(
  settingsObject,
  v.check(checkActors),
);
export const singleTriggerUpdate = v.pipe(
  v.strictObject({ ...fields, revision: routineRevision }),
  v.check((settings) => checkActors(settings)),
);
export type SingleTriggerSettings = v.InferOutput<typeof singleTriggerSettings>;

function toTrigger({
  trigger,
  allowedActors,
}: SingleTriggerSettings): RoutineTrigger {
  switch (trigger.type) {
    case "schedule":
      return { type: trigger.type, schedule: trigger.schedule };
    case "github.issue-label":
      return { type: trigger.type, labels: [trigger.label], allowedActors };
    default:
      return { type: trigger.type, allowedActors };
  }
}

export function fromSingleTrigger(
  settings: SingleTriggerSettings,
): RoutineSettings {
  const { trigger: _trigger, allowedActors: _actors, ...common } = settings;
  return { ...common, triggers: [toTrigger(settings)] };
}

/** The first Trigger and label stand for a Routine that has more. */
export function toSingleTrigger<T extends RoutineSettings>({
  triggers,
  ...common
}: T): Omit<T, "triggers"> &
  Pick<SingleTriggerSettings, "trigger" | "allowedActors"> {
  const [first] = triggers;
  if (!first) throw new Error("A Routine needs a Trigger");
  switch (first.type) {
    case "schedule":
      return {
        ...common,
        trigger: { version: 1, type: first.type, schedule: first.schedule },
        allowedActors: [],
      };
    case "github.issue-label": {
      const [label] = first.labels;
      if (label === undefined) throw new Error("A label Trigger needs a label");
      return {
        ...common,
        trigger: { version: 1, type: first.type, label },
        allowedActors: first.allowedActors,
      };
    }
    default:
      return {
        ...common,
        trigger: { version: 1, type: first.type },
        allowedActors: first.allowedActors,
      };
  }
}

const storedSettings = v.union([
  routineSettings,
  v.pipe(singleTriggerSettings, v.transform(fromSingleTrigger)),
]);

/** Reads saved settings of either shape. */
export const readSettings = (config: string): RoutineSettings =>
  v.parse(storedSettings, JSON.parse(config));

/**
 * What to save. Settings that fit the old shape keep it, so that the version
 * deployed before this one can still read them. An even older one requires a
 * comment Trigger's command.
 */
export function storedConfig(settings: RoutineSettings) {
  const [first, ...rest] = settings.triggers;
  const fits =
    rest.length === 0 &&
    (first?.type !== "github.issue-label" || first.labels.length === 1);
  if (!fits) return JSON.stringify(settings);
  const { trigger, ...single } = toSingleTrigger(settings);
  return JSON.stringify({
    ...single,
    trigger:
      trigger.type === "github.issue-comment"
        ? { ...trigger, command: "plan" }
        : trigger,
  });
}
