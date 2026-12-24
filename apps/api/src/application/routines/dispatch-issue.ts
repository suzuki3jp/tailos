import {
  githubIssueDigest,
  type ExecutionContext,
  type RunTrigger,
} from "@tailos/core/runner";
import type { ProjectRecord } from "@/application/projects/store.ts";
import {
  ProjectChanged,
  type AdmitIssueMessage,
} from "@/application/triggers/admit-trigger.ts";
import { agentConnectionId } from "@/application/auth/agent-connection.ts";
import type { parseGithubEvent } from "@/application/triggers/github-event.ts";
import type { Routine, RoutineTrigger } from "./routines.ts";

export type IssueIgnoreReason =
  | "repository"
  | "installation"
  | "issue_state"
  | "pull_request"
  | "label"
  | "comment"
  | "actor";
export type IssueResult = {
  routineId: string;
  sessionId: string;
  /** Absent while the message waits for the Session's current Turn. */
  runId?: string;
  disposition: "started" | "queued";
};
export type IssueReplayScope = {
  installationId: number;
  repositoryId: number;
  issueNumber: number;
};

type IssueEvent = Exclude<
  ReturnType<typeof parseGithubEvent>,
  { kind: "ignored" | "invalid" }
>;

const issueSources = {
  label: "github.issue-label",
  comment: "github.issue-comment",
} as const;

const unmatchedReason = {
  "pull-request": "pull_request",
  label: "label",
  comment: "comment",
} as const;

function githubTrigger(
  event: IssueEvent,
  issue: { issueNumber: number; issueContentHash?: string },
): RunTrigger {
  if (event.kind === "pull-request")
    return {
      kind: "github.pull-request",
      pullRequestNumber: issue.issueNumber,
    };
  if (event.kind === "label")
    return {
      kind: "github.issue-label",
      ...issue,
      label: event.data.label.name,
    };
  return { kind: "github.issue-comment", ...issue };
}

const allows = (trigger: RoutineTrigger, login: string) =>
  trigger.type !== "schedule" &&
  trigger.allowedActors.some(
    (actor) => actor.toLowerCase() === login.toLowerCase(),
  );
const usable = (routine: Routine) => routine.enabled && !routine.deletedAt;

/** Whether an event is what the Trigger waits for. */
function matches(trigger: RoutineTrigger, event: IssueEvent) {
  switch (event.kind) {
    case "pull-request":
      return trigger.type === event.source;
    case "label":
      return (
        trigger.type === "github.issue-label" &&
        trigger.labels.includes(event.data.label.name)
      );
    case "comment":
      return trigger.type === "github.issue-comment";
  }
}

/**
 * Gives one message to every Routine an event starts, however many of its
 * Triggers the event matches.
 */
export async function dispatchIssueEvent(
  input: {
    event: IssueEvent;
    deliveryId: string;
    diagnostics?: { traceId: string; requestId: string };
  },
  deps: {
    projects(): Promise<ProjectRecord[]>;
    routines(projectId: string): Promise<Routine[]>;
    replay(deliveryId: string, scope: IssueReplayScope): Promise<IssueResult[]>;
    admit: AdmitIssueMessage;
    ignored?(reason: IssueIgnoreReason): void;
  },
) {
  const { event } = input;
  const data = event.data;
  const source =
    event.kind === "pull-request" ? event.source : issueSources[event.kind];
  const deliveryKey =
    event.kind === "comment" ? event.data.comment.id : input.deliveryId;
  const scope = {
    installationId: data.installation.id,
    repositoryId: data.repository.id,
    issueNumber: data.issue.number,
  };
  const results = new Map(
    (await deps.replay(input.deliveryId, scope)).map((r) => [r.routineId, r]),
  );
  const started: string[] = [];
  let failed: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    failed = [];
    let conflict = false;
    for (const record of await deps.projects()) {
      const project = record.project;
      const ownerId = record.ownerId;
      if (
        project.repositoryId !== data.repository.id ||
        project.repository.toLowerCase() !==
          data.repository.full_name.toLowerCase()
      )
        continue;
      if (project.installationId !== data.installation.id) {
        deps.ignored?.("installation");
        continue;
      }
      if (data.issue.state !== "open") {
        deps.ignored?.("issue_state");
        continue;
      }
      if (event.kind !== "pull-request" && event.data.issue.pull_request) {
        deps.ignored?.("pull_request");
        continue;
      }
      deps.ignored?.(unmatchedReason[event.kind]);
      const itemKind =
        event.kind === "pull-request" ? "github.pull-request" : "github.issue";
      const collection = event.kind === "pull-request" ? "pull" : "issues";
      const itemUrl = `https://github.com/${project.repository}/${collection}/${data.issue.number}`;
      const repository = {
        repository: project.repository,
        repositoryId: project.repositoryId,
        installationId: project.installationId,
        defaultBranch: data.repository.default_branch,
      };
      const issue = {
        issueNumber: data.issue.number,
        ...(event.kind !== "pull-request" && {
          issueContentHash: await githubIssueDigest(event.data.issue),
        }),
      };
      const routines = await deps.routines(project.id);
      // Admission finds the existing Routine Session atomically and queues
      // the delivery, or starts a Session when none exists.
      for (const routine of routines) {
        if (!usable(routine) || results.has(routine.id)) continue;
        const matched = routine.triggers.filter((item) => matches(item, event));
        if (matched.length === 0) continue;
        if (!matched.some((item) => allows(item, data.sender.login))) {
          deps.ignored?.("actor");
          continue;
        }
        const trigger = githubTrigger(event, issue);
        let body = routine.prompt;
        if (event.kind === "comment") body = event.data.comment.body;
        if (event.kind === "pull-request")
          body = JSON.stringify({
            pullRequestNumber: data.issue.number,
            ...event.details,
          });
        const executionContext: ExecutionContext = {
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
          // A comment is the user's message; the Routine says what to do
          // with it.
          ...(event.kind !== "label" && {
            instructions: routine.prompt,
          }),
          repository,
          trigger,
        };
        try {
          const receipt = await deps.admit({
            source,
            idempotencyKey: JSON.stringify([
              project.id,
              routine.id,
              deliveryKey,
            ]),
            deliveryId: input.deliveryId,
            ownerId,
            projectId: project.id,
            projectRevision: record.revision,
            routineId: routine.id,
            routineRevision: routine.revision,
            repositoryId: project.repositoryId,
            issueNumber: data.issue.number,
            initialTitle: data.issue.title,
            triggerMetadata: JSON.stringify({
              kind: itemKind,
              repository: project.repository,
              number: data.issue.number,
              url: itemUrl,
            }),
            target: JSON.stringify({
              version: 1,
              kind: itemKind,
              repositoryId: project.repositoryId,
              ...(event.kind === "pull-request"
                ? { pullRequestNumber: data.issue.number }
                : { issueNumber: data.issue.number }),
            }),
            body,
            executionContext: JSON.stringify(executionContext),
            timeoutMs: project.maxRunMinutes * 60_000,
            diagnostics: input.diagnostics,
          });
          if (receipt.started) started.push(receipt.started);
          results.set(routine.id, {
            routineId: routine.id,
            sessionId: receipt.sessionId,
            ...(receipt.runId && { runId: receipt.runId }),
            disposition: receipt.disposition,
          });
        } catch (error) {
          failed.push(routine.id);
          if (error instanceof ProjectChanged) conflict = true;
        }
      }
    }
    if (!conflict || attempt === 1) break;
  }
  return {
    results: [...results.values()].sort((a, b) =>
      a.routineId.localeCompare(b.routineId),
    ),
    failed,
    started,
  };
}
