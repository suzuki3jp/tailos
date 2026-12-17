import { agentEfforts, type AgentEngine } from "@tailos/core/models";

/** What a message asks for; anything left out is for the API to decide. */
export type ModelEffort = {
  engine?: AgentEngine;
  model?: string;
  effort?: string;
};

/** A Model Provider with its model and effort; left out, its defaults. */
export type ModelSelection = ModelEffort & { engine: AgentEngine };

/** Switches the model, keeping the effort when the new model supports it. */
export function selectModel(
  { effort }: ModelSelection,
  engine: AgentEngine,
  model?: string,
): ModelSelection {
  return {
    engine,
    ...(model && { model }),
    ...(effort && agentEfforts(engine, model).includes(effort) && { effort }),
  };
}
