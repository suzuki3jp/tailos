import * as v from "valibot";
import { pullRequestTriggerTypes } from "@tailos/core/runner";
import {
  label,
  routineFields,
  routineSettings,
  type RoutineSettings,
  type RoutineTrigger,
} from "./routines.ts";
import { schedule } from "./schedule.ts";

/**
 * The shape of a Routine from when it had exactly one Trigger, with one label
 * and its users beside it. Rows and history saved then still have it.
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
const singleTriggerSettings = v.pipe(
  v.strictObject({
    ...routineFields,
    trigger: singleTrigger,
    allowedActors: v.pipe(v.array(v.string()), v.maxLength(100)),
  }),
  v.check(({ trigger, allowedActors }) =>
    trigger.type === "schedule"
      ? allowedActors.length === 0
      : allowedActors.length > 0,
  ),
);
type SingleTriggerSettings = v.InferOutput<typeof singleTriggerSettings>;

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

function fromSingleTrigger(settings: SingleTriggerSettings): RoutineSettings {
  const { trigger: _trigger, allowedActors: _actors, ...common } = settings;
  return { ...common, triggers: [toTrigger(settings)] };
}

const storedSettings = v.union([
  routineSettings,
  v.pipe(singleTriggerSettings, v.transform(fromSingleTrigger)),
]);

/** Reads saved settings of either shape. */
export const readSettings = (config: string): RoutineSettings =>
  v.parse(storedSettings, JSON.parse(config));
