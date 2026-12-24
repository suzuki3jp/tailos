import type { DiagnosticReader } from "@/application/diagnostics/store.ts";
import type { ProjectStore } from "@/application/projects/store.ts";
import type { RoutineStore } from "@/application/routines/routines.ts";
import type {
  SessionListStore,
  SessionSummary,
} from "@/application/sessions/list-sessions.ts";
import type { RunStatus } from "@tailos/core/run-status";
import type { TimelineItem } from "@tailos/core/timeline";
import type { RunSettings } from "./run-settings.ts";

export type MessageSummary = {
  id: string;
  seq: number;
  authorKind: "user" | "automation" | "agent";
  runId: string | null;
  createdAt: number;
  /** The beginning of the message; `bodyLength` counts all of it. */
  body: string;
  bodyLength: number;
};
/** A message that waits for the Session's current Turn to finish. */
export type QueuedMessage = {
  id: number;
  source: string;
  deliveryId: string | null;
  routineId: string | null;
  authorKind: "user" | "automation";
  receivedAt: number;
  body: string;
};
export type SessionReads = SessionListStore & {
  find(ownerId: string, id: string): Promise<SessionSummary | null>;
  messages(
    ownerId: string,
    sessionId: string,
    afterSeq: number,
    limit: number,
  ): Promise<MessageSummary[]>;
  messageBody(ownerId: string, id: string): Promise<string | null>;
  queued(
    ownerId: string,
    sessionId: string,
    afterId: number,
    limit: number,
  ): Promise<QueuedMessage[]>;
};

export type RunPosition = { createdAt: number; id: string };
export type RunSummary = RunPosition & {
  sessionId: string;
  projectId: string | null;
  startMessageId: string;
  status: RunStatus;
  errorCode: string | null;
  finishedAt: number | null;
  deadlineAt: number;
  /** Null when the stored settings cannot be read. */
  settings: RunSettings | null;
};
export type RunDetail = RunSummary & {
  /** What the Run published, as stored. */
  result: string | null;
  /** The deliveries and messages that led to this Run. */
  origins: {
    source: string;
    disposition: string;
    receivedAt: number;
    deliveryId: string | null;
    routineId: string | null;
    routineRevision: number | null;
  }[];
  /** The comment that shows the Run's state on its GitHub issue. */
  issueNotification: {
    desiredState: string;
    commentId: number | null;
    delivered: boolean;
    attempts: number;
    nextAttemptAt: number | null;
    errorCategory: string | null;
  } | null;
};
export type RunReads = {
  /** Newest first. */
  list(
    ownerId: string,
    limit: number,
    filter: {
      sessionId?: string;
      projectId?: string;
      status?: RunStatus;
      before?: RunPosition;
    },
  ): Promise<RunSummary[]>;
  find(ownerId: string, id: string): Promise<RunDetail | null>;
  /** What the Run's Agent did, oldest first; null when the Run is not found. */
  log(
    ownerId: string,
    runId: string,
    after: number,
    limit: number,
  ): Promise<{ items: TimelineItem[]; next: number | null } | null>;
  /** One side of an item; the other is not read. */
  logItem(
    ownerId: string,
    itemId: string,
    side: "input" | "output",
  ): Promise<StoredText | { state: "not_recorded" } | null>;
  artifact(
    ownerId: string,
    runId: string,
    file: "events.ndjson" | "result.json",
  ): Promise<StoredText | { state: "not_ready" } | null>;
};

/** A stored text, or why it cannot be read. */
export type StoredText =
  | { state: "available"; text: string }
  | { state: "expired" | "unavailable" | "unreadable" };

export type AccountView = {
  name: string | null;
  connections: {
    codex: { state: string };
    claude: { state: string; savedAt?: number; expiresAt?: number };
  };
  mcpKeys: { name: string; createdAt: number; expiresAt: number }[];
};

/**
 * Everything an Agent may read in Tailos. Whoever lets a request in decides
 * the owner; every read takes that owner, including reads of an ID that came
 * from another read. No credential or storage key crosses this boundary.
 */
export type InspectionStore = {
  account(ownerId: string): Promise<AccountView>;
  projects: Pick<ProjectStore, "page" | "settings" | "history">;
  routines: Pick<RoutineStore, "list" | "find" | "history">;
  sessions: SessionReads;
  runs: RunReads;
  diagnostics: Pick<DiagnosticReader, "traces" | "events" | "artifacts"> & {
    text(ownerId: string, artifactId: string): Promise<StoredText | null>;
  };
};
