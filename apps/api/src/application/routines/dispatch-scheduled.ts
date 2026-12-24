import type { ExecutionContext } from "@tailos/core/runner";
import { agentConnectionId } from "@/application/auth/agent-connection.ts";
import type { ProjectRecord } from "@/application/projects/store.ts";
import {
  ProjectChanged,
  type AdmitTrigger,
} from "@/application/triggers/admit-trigger.ts";
import type { Routine } from "./routines.ts";
import { matchesSchedule } from "./schedule.ts";

export async function dispatchScheduledRoutines(
  scheduledAt: number,
  deps: {
    candidates(scheduledAt: number): Promise<Routine[]>;
    projects(): Promise<ProjectRecord[]>;
    defaultBranch(project: ProjectRecord["project"]): Promise<string>;
    admit: AdmitTrigger;
    start(runId: string): Promise<void>;
  },
) {
  const due = (await deps.candidates(scheduledAt)).filter(
    (routine) =>
      routine.enabled &&
      !routine.deletedAt &&
      routine.triggers.some(
        (trigger) =>
          trigger.type === "schedule" &&
          matchesSchedule(trigger.schedule, scheduledAt),
      ),
  );
  if (due.length === 0) return;

  const projects = new Map(
    (await deps.projects()).map((record) => [record.project.id, record]),
  );
  const branches = new Map<string, Promise<string>>();
  const results = await Promise.allSettled(
    due.map(async (routine) => {
      const record = projects.get(routine.projectId);
      if (!record) return;
      const { project, ownerId } = record;
      const previous = branches.get(project.id);
      const branch = previous ?? deps.defaultBranch(project);
      branches.set(project.id, branch);
      const context: ExecutionContext = {
        version: 1,
        engine: routine.engine,
        connectionId: agentConnectionId(routine.engine, ownerId),
        ...(routine.model && { model: routine.model }),
        ...(routine.effort && { effort: routine.effort }),
        routine: {
          id: routine.id,
          revision: routine.revision,
          projectRevision: record.revision,
        },
        repository: {
          repository: project.repository,
          repositoryId: project.repositoryId,
          installationId: project.installationId,
          defaultBranch: await branch,
        },
        trigger: { kind: "schedule", scheduledAt },
      };
      const key = JSON.stringify([project.id, routine.id, scheduledAt]);
      try {
        const receipt = await deps.admit({
          source: "schedule",
          ownerId,
          projectId: project.id,
          projectRevision: record.revision,
          routine: { id: routine.id, revision: routine.revision },
          target: JSON.stringify({
            version: 1,
            kind: "github.repository",
            repositoryId: project.repositoryId,
          }),
          initialTitle: routine.name,
          idempotencyKey: key,
          concurrencyKey: key,
          prompt: routine.prompt,
          executionContext: JSON.stringify(context),
          timeoutMs: project.maxRunMinutes * 60_000,
        });
        if (!receipt.replayed) await deps.start(receipt.runId);
      } catch (error) {
        if (!(error instanceof ProjectChanged)) throw error;
      }
    }),
  );
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length > 0)
    throw new Error(`${failures.length} scheduled Routine(s) failed to start`);
}
