import { claudeConnectionId } from "@/application/auth/claude.ts";
import { codexConnectionId } from "@/application/auth/device.ts";
import type {
  AccountView,
  InspectionStore,
  RunReads,
} from "@/application/inspection/inspection.ts";
import type { Bindings } from "@/bindings.ts";
import { readAccountProfile } from "@/infrastructure/d1/account.ts";
import { d1McpKeys } from "@/infrastructure/d1/mcp-keys.ts";
import { d1Messages } from "@/infrastructure/d1/messages.ts";
import { d1Projects } from "@/infrastructure/d1/projects.ts";
import { d1Routines } from "@/infrastructure/d1/routines.ts";
import { d1Runs } from "@/infrastructure/d1/runs.ts";
import { d1Sessions } from "@/infrastructure/d1/sessions.ts";
import { d1RunLog } from "@/infrastructure/d1/timeline.ts";
import { diagnosticReader } from "@/infrastructure/diagnostics/store.ts";
import { readRunArtifact } from "@/infrastructure/r2/run-artifacts.ts";

/** The state of each model connection, without its account or its codes. */
async function connections(
  env: Bindings,
  ownerId: string,
): Promise<AccountView["connections"]> {
  const credentials = env.CREDENTIALS;
  if (!credentials || !env.CREDENTIAL_ENCRYPTION_KEY)
    return {
      codex: { state: "unavailable" },
      claude: { state: "unavailable" },
    };
  const [codex, claude] = await Promise.all([
    credentials
      .getByName(codexConnectionId(ownerId))
      .status()
      .catch(() => null),
    credentials
      .getByName(claudeConnectionId(ownerId))
      .claudeStatus()
      .catch(() => null),
  ]);
  return {
    // A pending connection also carries the code that completes it.
    codex: { state: codex?.state ?? "unavailable" },
    claude:
      claude?.state === "connected"
        ? {
            state: claude.state,
            savedAt: claude.savedAt,
            expiresAt: claude.expiresAt,
          }
        : { state: claude?.state ?? "unavailable" },
  };
}

function runArtifact(env: Bindings, find: RunReads["find"]) {
  const read: RunReads["artifact"] = async (ownerId, runId, file) => {
    const run = await find(ownerId, runId);
    if (!run) return null;
    if (run.status !== "succeeded" && run.status !== "failed")
      return { state: "not_ready" };
    if (!env.RUN_ARTIFACTS) return { state: "unavailable" };
    const terminal =
      run.status === "succeeded"
        ? { status: run.status }
        : { status: run.status, errorCode: run.errorCode ?? "unknown" };
    try {
      const response = await readRunArtifact(
        env.RUN_ARTIFACTS,
        runId,
        file,
        terminal,
      );
      return response
        ? { state: "available", text: await response.text() }
        : { state: "unavailable" };
    } catch {
      return { state: "unreadable" };
    }
  };
  return read;
}

/** Reads the same stored data as the Web, for an Agent. */
export function inspectionStore(env: Bindings): InspectionStore {
  const runs = d1Runs(env.DB);
  const diagnostics = diagnosticReader(env.DB, env.RUN_ARTIFACTS);
  return {
    async account(ownerId) {
      const [profile, keys, connected] = await Promise.all([
        readAccountProfile(env.DB, ownerId),
        d1McpKeys(env.DB).list(ownerId),
        connections(env, ownerId),
      ]);
      return {
        name: profile?.name ?? null,
        connections: connected,
        mcpKeys: keys.map(({ name, createdAt, expiresAt }) => ({
          name,
          createdAt,
          expiresAt,
        })),
      };
    },
    projects: d1Projects(env.DB),
    routines: d1Routines(env.DB),
    sessions: { ...d1Sessions(env.DB), ...d1Messages(env.DB) },
    runs: {
      ...runs,
      ...d1RunLog(env.DB, env.RUN_ARTIFACTS),
      artifact: runArtifact(env, runs.find),
    },
    diagnostics: {
      ...diagnostics,
      async text(ownerId, artifactId) {
        try {
          const response = await diagnostics.body(ownerId, artifactId);
          if (!response) return null;
          if (response.status === 410) return { state: "expired" };
          if (response.status === 404) return { state: "unavailable" };
          return response.ok
            ? { state: "available", text: await response.text() }
            : { state: "unreadable" };
        } catch {
          return { state: "unreadable" };
        }
      },
    },
  };
}
