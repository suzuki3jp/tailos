import { agentEngineLabels } from "@tailos/core/models";
import type { Routine, RoutineTrigger } from "@/entities/routine";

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
  "github.pr-comment-deleted": "comment deleted",
} satisfies Record<GithubTrigger["type"], string>;

type GithubTrigger = Exclude<RoutineTrigger, { type: "schedule" }>;

export function triggerEvent(trigger: GithubTrigger) {
  return triggerEvents[trigger.type];
}

export function triggerSubject(trigger: GithubTrigger) {
  return trigger.type === "github.issue-label" ||
    trigger.type === "github.issue-comment"
    ? "Issue"
    : "PR";
}

/** What narrows the event: the labels, any one of which is enough. */
export function triggerConditions(trigger: RoutineTrigger) {
  return trigger.type === "github.issue-label" ? trigger.labels : [];
}
