import type { Bindings } from "@/bindings.ts";
import { dispatchScheduledRoutines } from "@/application/routines/dispatch-scheduled.ts";
import { d1Projects } from "@/infrastructure/d1/projects.ts";
import { scheduledRoutineCandidates } from "@/infrastructure/d1/routines.ts";
import { admitTrigger } from "@/infrastructure/d1/trigger-admission.ts";
import { githubApp } from "./github-app.ts";

export function startScheduledRoutines(
  env: Bindings,
  scheduledAt: number,
  start: (runId: string) => Promise<void>,
) {
  return dispatchScheduledRoutines(scheduledAt, {
    candidates: (at) => scheduledRoutineCandidates(env.DB, at),
    projects: () => d1Projects(env.DB).list(),
    defaultBranch: (project) => githubApp(env).defaultBranch(project),
    admit: (input) => admitTrigger(env.DB, input),
    start,
  });
}
