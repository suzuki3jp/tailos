import { agentEngineLabels } from "@tailos/core/models";
import type { Routine } from "@/entities/routine";

/** The model and effort, falling back to the provider's defaults. */
export function modelLabel({
  engine,
  model,
  effort,
}: Pick<Routine, "engine" | "model" | "effort">) {
  return `${model ?? `${agentEngineLabels[engine]} default`} / ${effort ?? "default"}`;
}

const triggerEvents = {
  "github.issue-label": "labeled",
  "github.issue-comment": "commented",
  "github.pr-opened": "opened",
  "github.pr-updated": "updated",
  "github.pr-commented": "commented",
} satisfies Record<Routine["trigger"]["type"], string>;

/** The GitHub event that starts the Routine, as in "Issue on Labeled". */
export function triggerEvent(trigger: Routine["trigger"]) {
  const item =
    trigger.type === "github.issue-label" ||
    trigger.type === "github.issue-comment"
      ? "Issue"
      : "PR";
  return `${item} on ${triggerEvents[trigger.type]}`;
}

/** What narrows the event: the label, or the comment command. */
export function triggerCondition(trigger: Routine["trigger"]) {
  if (trigger.type === "github.issue-label") return trigger.label;
  if (trigger.type === "github.issue-comment")
    return `@tailos ${trigger.command}`;
  return undefined;
}
