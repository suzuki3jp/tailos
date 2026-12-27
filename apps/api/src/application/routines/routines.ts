import * as v from "valibot";
import { agentEngines, supportsSelection } from "@tailos/core/models";
import type { AgentConnected } from "@/application/auth/agent-connection.ts";
import { promptText, pullRequestTriggerTypes } from "@tailos/core/runner";
import { allowedActors, projectName } from "@/application/projects/settings.ts";
import { schedule } from "./schedule.ts";

export const implementationPrompt =
  "Implement the GitHub issue identified by the structured job context. Read the issue and its comments with gh, make the required changes, and run relevant checks. Commit the changes on a new branch, push it, and open a pull request with gh whose body includes Closes #<issue number>. Summarize the result with the pull request URL.";
/**
 * Earlier default implementation prompts: from before the Agent opened pull
 * requests itself, and from when it read the issue with a Tailos tool.
 * Migrations 0015 and 0018 replaced them in Routines; a Session started
 * before then still carries one into its next Turns.
 */
export const legacyImplementationPrompts = [
  "Implement the GitHub issue identified by the structured job context. Read the issue using tailos_github_get, make the required changes, run relevant checks, and summarize the result. Tailos handles publishing.",
  "Implement the GitHub issue identified by the structured job context. Read the issue using tailos_github_get, make the required changes, and run relevant checks. Commit the changes on a new branch, push it, and open a pull request with gh whose body includes Closes #<issue number>. Summarize the result with the pull request URL.",
] as const;
/** A Turn's Routine instructions, with an old default prompt replaced. */
export const currentInstructions = (instructions: string | undefined) =>
  legacyImplementationPrompts.some((prompt) => prompt === instructions)
    ? implementationPrompt
    : instructions;
export const label = v.pipe(v.string(), v.minLength(1), v.maxLength(50));
/** How many labels, and how many users, one Trigger can hold. */
export const maxTriggerItems = 100;
/** What starts a Routine; each GitHub Trigger has its own allowed users. */
const routineTrigger = v.variant("type", [
  v.strictObject({
    type: v.literal("github.issue-label"),
    /** Any one of these labels starts the Routine. */
    labels: v.pipe(
      v.array(label),
      v.minLength(1),
      v.maxLength(maxTriggerItems),
    ),
    allowedActors,
  }),
  // A new comment on an issue. What to do with it is up to the prompt.
  v.strictObject({ type: v.literal("github.issue-comment"), allowedActors }),
  v.strictObject({ type: v.picklist(pullRequestTriggerTypes), allowedActors }),
  v.strictObject({ type: v.literal("schedule"), schedule }),
]);
export type RoutineTrigger = v.InferOutput<typeof routineTrigger>;
const maxTriggers = 10;
const option = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.check((value) => !/[\p{Cc}\u2028\u2029]/u.test(value)),
);
/** What a Routine has besides its Triggers. */
export const routineFields = {
  name: projectName,
  enabled: v.optional(v.boolean(), false),
  prompt: promptText,
  engine: v.picklist(agentEngines),
  model: v.optional(option),
  effort: v.optional(option),
};
const revision = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
export const routineSettings = v.strictObject({
  ...routineFields,
  triggers: v.pipe(
    v.array(routineTrigger),
    v.minLength(1),
    v.maxLength(maxTriggers),
  ),
});
export const routineUpdate = v.strictObject({
  ...routineSettings.entries,
  revision,
});
export type RoutineSettings = v.InferOutput<typeof routineSettings>;
export type Routine = RoutineSettings & {
  id: string;
  projectId: string;
  revision: number;
  deletedAt: number | null;
};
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
