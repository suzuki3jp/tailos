import * as v from "valibot";
import { agentEngines, supportsSelection } from "@tailos/core/models";
import type { AgentConnected } from "@/application/auth/agent-connection.ts";
import { promptText, pullRequestTriggerTypes } from "@tailos/core/runner";
import { projectName } from "@/application/projects/settings.ts";
import { schedule } from "./schedule.ts";

export const implementationPrompt =
  "Implement the GitHub issue identified by the structured job context. Read the issue using tailos_github_get, make the required changes, and run relevant checks. Commit the changes on a new branch, push it, and open a pull request with gh whose body includes Closes #<issue number>. Summarize the result with the pull request URL.";
/**
 * The default implementation prompt from before the Agent opened pull
 * requests itself. Migration 0015 replaced it in Routines; a Session started
 * before then still carries it into its next Turns.
 */
export const legacyImplementationPrompt =
  "Implement the GitHub issue identified by the structured job context. Read the issue using tailos_github_get, make the required changes, run relevant checks, and summarize the result. Tailos handles publishing.";
/** A Turn's Routine instructions, with the old default prompt replaced. */
export const currentInstructions = (instructions: string | undefined) =>
  instructions === legacyImplementationPrompt
    ? implementationPrompt
    : instructions;
export const labelTrigger = v.strictObject({
  version: v.literal(1),
  type: v.literal("github.issue-label"),
  label: v.pipe(v.string(), v.minLength(1), v.maxLength(50)),
});
/**
 * A new comment on an issue. What to do with it is up to the Routine's
 * prompt. Triggers saved when only `@tailos plan` started a Routine still
 * carry its command, which is dropped as they are read.
 */
const commentTrigger = v.object({
  version: v.literal(1),
  type: v.literal("github.issue-comment"),
});
const pullRequestTrigger = v.strictObject({
  version: v.literal(1),
  type: v.picklist(pullRequestTriggerTypes),
});
const scheduleTrigger = v.strictObject({
  version: v.literal(1),
  type: v.literal("schedule"),
  schedule,
});
const option = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.check((value) => !/[\p{Cc}\u2028\u2029]/u.test(value)),
);
const routineFields = {
  name: projectName,
  enabled: v.optional(v.boolean(), false),
  trigger: v.variant("type", [
    labelTrigger,
    commentTrigger,
    pullRequestTrigger,
    scheduleTrigger,
  ]),
  allowedActors: v.pipe(v.array(v.string()), v.maxLength(100)),
  prompt: promptText,
  engine: v.picklist(agentEngines),
  model: v.optional(option),
  effort: v.optional(option),
};
const revision = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const settingsObject = v.strictObject(routineFields);
const checkActors = ({
  trigger,
  allowedActors,
}: v.InferOutput<typeof settingsObject>) =>
  trigger.type === "schedule"
    ? allowedActors.length === 0
    : allowedActors.length > 0;
export const routineSettings = v.pipe(settingsObject, v.check(checkActors));
export const routineUpdate = v.pipe(
  v.strictObject({ ...routineFields, revision }),
  v.check((settings) => checkActors(settings)),
);
export const routine = v.strictObject({
  ...routineFields,
  id: v.pipe(v.string(), v.uuid()),
  projectId: v.pipe(v.string(), v.uuid()),
  revision,
  deletedAt: v.nullable(v.number()),
});
export type RoutineSettings = v.InferOutput<typeof routineSettings>;
export type Routine = v.InferOutput<typeof routine>;
export type RoutineChange = {
  id: number;
  routineId: string;
  actorId: string;
  createdAt: number;
  before: RoutineSettings | null;
  after: RoutineSettings | null;
};
export type RoutineStore = {
  list(ownerId: string, projectId: string): Promise<Routine[] | null>;
  /** One Routine, also after it was deleted: earlier Runs still name it. */
  find(ownerId: string, id: string): Promise<Routine | null>;
  save(
    ownerId: string,
    projectId: string,
    settings: RoutineSettings,
    current?: { id: string; revision: number },
  ): Promise<Routine | null>;
  remove(
    ownerId: string,
    projectId: string,
    id: string,
    revision: number,
  ): Promise<boolean>;
  history(
    ownerId: string,
    projectId: string,
    before?: number,
    limit?: number,
  ): Promise<{ changes: RoutineChange[]; nextCursor: number | null } | null>;
  candidates(projectId: string): Promise<Routine[]>;
};
export async function validateRoutine(
  settings: RoutineSettings,
  connected: AgentConnected,
  ownerId: string,
) {
  const selection = supportsSelection(
    settings.engine,
    settings.model,
    settings.effort,
  );
  if (selection === "unsupported_model" || selection === "unsupported_effort")
    return selection;
  if (!settings.enabled) return null;
  // Without an explicit model, the provider may select any catalog default. A mixed
  // catalog cannot verify this combination; disabled saves still work.
  if (selection === "ambiguous_effort") return "configuration_unverified";
  return (await connected(ownerId, settings.engine).catch(() => false))
    ? null
    : "configuration_unverified";
}
