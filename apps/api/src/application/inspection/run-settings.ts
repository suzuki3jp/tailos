import { ExecutionContext, type RunTrigger } from "@tailos/core/runner";
import * as v from "valibot";

/** What a Run was started with, without what identifies its credentials. */
export type RunSettings = {
  engine: ExecutionContext["engine"];
  model: string | null;
  effort: string | null;
  routine: { id: string; revision: number } | null;
  repository: { name: string; defaultBranch: string } | null;
  trigger: RunTrigger | null;
  /** The Routine's prompt when the Run started. */
  instructions: string | null;
};

/**
 * Reads a Run's stored settings. They also name the model connection and the
 * GitHub installation, so only the fields listed here are returned.
 */
export function runSettings(stored: string): RunSettings | null {
  let context: ExecutionContext;
  try {
    context = v.parse(ExecutionContext, JSON.parse(stored));
  } catch {
    return null;
  }
  const agent = context.engine === "fake" ? undefined : context;
  return {
    engine: context.engine,
    model: agent?.model ?? null,
    effort: agent?.effort ?? null,
    routine: agent?.routine
      ? { id: agent.routine.id, revision: agent.routine.revision }
      : null,
    repository: agent?.repository
      ? {
          name: agent.repository.repository,
          defaultBranch: agent.repository.defaultBranch,
        }
      : null,
    trigger: agent?.trigger ?? null,
    instructions: agent?.instructions ?? null,
  };
}
