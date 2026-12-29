import type { D1Database, DurableObjectId } from "@cloudflare/workers-types";
import type { DiagnosticBatch } from "@tailos/core/diagnostics";

import type { ClaudeConnectionControl } from "@/application/auth/claude.ts";
import type { ConnectionControl } from "@/application/auth/device.ts";
import type { BrowserApiOrigins } from "@/application/auth/login.ts";

/** The Run's current Codex access, issued outside the container. */
export type ModelAccess = {
  accessToken: string;
  accountId: string;
  accessVersion: string;
};

/**
 * What an image is for: `public` ones are published for pull requests and
 * issues, `session` ones are attached to the reply on the Session's page.
 */
export type ImageUse = "public" | "session";

/**
 * The Run that publishes or attaches an image, and the image's place among
 * the Run's images of the same use, from 1; or why it may not.
 */
export type ImageAdmission =
  | { state: "admitted"; runId: string; seq: number }
  | { state: "closed" | "limit" };

/** RPC methods used by the API Worker and the egress entrypoints. */
export interface RunnerControl {
  schedule(runId: string, sessionId: string): Promise<void>;
  checkHealth(): Promise<boolean>;
  cleanupDiagnostics(): Promise<void>;
  ingestDiagnostics(
    runId: string,
    bearer: string,
    batch: DiagnosticBatch,
  ): Promise<boolean | "limit">;
  githubToken(runId?: string): Promise<string | null>;
  recordPush(
    runId: string | undefined,
    repository: string,
    branches: string[],
  ): Promise<void>;
  claudeAccess(runId?: string): Promise<string | null>;
  modelAccess(runId?: string): Promise<ModelAccess | null>;
  rejectModelAccess(
    runId: string | undefined,
    accessVersion: string,
  ): Promise<void>;
  /**
   * Whether the Runner says that the current Run's Agent works now, before the
   * Run's deadline. False when it cannot be asked.
   */
  agentWorking(): Promise<boolean>;
  /**
   * Counts an image that the current Run's working Agent publishes or
   * attaches. Only a Run with a repository publishes.
   */
  admitImage(use?: ImageUse): Promise<ImageAdmission>;
  /** The current Turn's Browser Run session, acquired on first use. */
  browserSession(): Promise<string | null>;
  /** Forwards a request for one of the Session's dev servers. */
  fetch(request: Request): Promise<Response>;
}

export interface SessionStreamControl {
  notify(sessionId: string): Promise<void>;
}

export type RunArtifactsBucket = {
  // The body is the R2 object's stream, typed by the Workers runtime.
  get(key: string): Promise<{
    text(): Promise<string>;
    body?: unknown;
    size?: number;
    httpMetadata?: { contentType?: string };
  } | null>;
  put(
    key: string,
    contents: string | Uint8Array,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
    },
  ): Promise<unknown>;
  delete?(key: string): Promise<void>;
  list?(options: { prefix: string; limit: number; cursor?: string }): Promise<{
    objects: { key: string; uploaded: Date }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

/** The part of the Browser Run binding that the Runner's browser uses. */
export type BrowserBinding = {
  acquire(options: {
    keepAlive?: number;
    outboundByHost?: Record<string, Fetcher>;
  }): Promise<{ sessionId: string }>;
  connectSession(sessionId: string): Promise<{ webSocket: Fetcher }>;
  getSession(sessionId: string): Promise<{ endTime?: number } | null>;
  closeSession(sessionId: string): Promise<unknown>;
};

export type Bindings = BrowserApiOrigins & {
  DB: D1Database;
  RUN_ARTIFACTS?: RunArtifactsBucket;
  BROWSER?: BrowserBinding;
  RUNNER?: {
    getByName(name: string): RunnerControl;
    get(id: DurableObjectId): RunnerControl;
    newUniqueId(): DurableObjectId;
  };
  SESSION_STREAM?: {
    getByName(name: string): SessionStreamControl & {
      fetch(
        input: string,
        init: { headers: Record<string, string> },
      ): Promise<Response>;
    };
  };
  TAILOS_TEST_TOKEN?: string;
  TAILOS_GH_APP_ID?: string;
  TAILOS_GH_APP_PRIVATE_KEY?: string;
  TAILOS_GH_WEBHOOK_SECRET?: string;
  CREDENTIAL_ENCRYPTION_KEY?: string;
  CREDENTIALS?: {
    getByName(name: string): ConnectionControl & ClaudeConnectionControl;
  };
  BETTER_AUTH_SECRET?: string;
  TAILOS_PREVIEW?: "true";
  TAILOS_GITHUB_OAUTH_CLIENT_ID?: string;
  TAILOS_GITHUB_OAUTH_CLIENT_SECRET?: string;
};
