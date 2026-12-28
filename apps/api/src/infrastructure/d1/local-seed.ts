import type { D1Database } from "@cloudflare/workers-types";
import type { ExecutionContext } from "@tailos/core/runner";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { RoutineSettings } from "../../application/routines/routines.ts";
import type { Project } from "../../application/projects/settings.ts";
import {
  authAccounts,
  projects,
  routines,
  runs,
  sessionMessages,
  sessions,
  users,
} from "./schema.ts";

export const seedGithubId = "9007199254740991";
const ownerId = "c67e6625-eb4a-4aeb-806f-4ed1e05650bb";
const email = "seed-operator@example.test";

const sampleProject = {
  id: "54441f02-f21a-4461-a6dd-dc2fc14c91d7",
  name: "Sample project",
  repository: "tailos-fixtures/sample",
  repositoryId: 9007199254740990,
  installationId: 9007199254740991,
  maxRunMinutes: 30,
} satisfies Project;

const emptyProject = {
  ...sampleProject,
  id: "c2f142f5-d8f2-4766-9c76-4fcb2f6e3ab7",
  name: "Empty project",
  repository: "tailos-fixtures/empty",
  repositoryId: 9007199254740989,
} satisfies Project;

const routineConfig = {
  name: "Review a sample issue",
  enabled: false,
  triggers: [
    {
      type: "github.issue-label",
      labels: ["seed-review"],
      allowedActors: ["seed-operator"],
    },
  ],
  prompt: "Review the sample issue and summarize the next steps.",
  engine: "codex",
} satisfies RoutineSettings;

const executionContext = JSON.stringify({
  version: 1,
  engine: "fake",
} satisfies ExecutionContext);

const conversations = [
  {
    id: "0cbeeff2-5375-4bab-9b37-ac309d264de8",
    runId: "05d5e1a6-d113-4b4b-9fa2-fa33d38485a2",
    messageId: "601a8dda-1294-46bf-9224-efc20ecca196",
    title: "Release checklist",
    prompt: "What should we check before publishing the next release?",
    status: "succeeded",
  },
  {
    id: "c9a4799a-9b8e-40e0-ac91-f2cc9c8ee72b",
    runId: "b1b9f910-591c-448e-a830-c8aeb6592d1b",
    messageId: "6329acda-e4b5-48d3-89d1-a57320e7c690",
    title: "Investigate a failed build",
    prompt: "Can you find out why the sample build failed?",
    status: "failed",
  },
  // More than the sidebar first shows of a Project, so See more appears.
  {
    id: "3f0c2a4e-6d1b-4c8e-9a7f-2b5d8e1c4a60",
    runId: "8a2e5c71-4b9d-4f3a-b6e8-1c7d9f2a5b34",
    messageId: "d4b7e1a9-2c6f-4e8b-a3d5-9f1c7b2e6a48",
    title: "Update the README",
    prompt: "Can you refresh the setup steps in the README?",
    status: "succeeded",
  },
  {
    id: "7b9d1e3f-5a2c-4d6e-8f1a-3c5e7a9b1d72",
    runId: "2c4e6a8b-1d3f-4a5c-9e7b-5f1a3c5e7b96",
    messageId: "e6a8c2d4-9b1f-4c3e-b5a7-1d3f5b7d9e20",
    title: "Add a lint rule",
    prompt: "Add a lint rule that rejects unused exports.",
    status: "succeeded",
  },
  {
    id: "b5d7f9a1-3c5e-4f7a-9b1d-7e9f1b3d5f84",
    runId: "6e8a1c3e-5b7d-4f9a-8c2e-9a1c3e5a7c18",
    messageId: "f8c1e3a5-7d9b-4a2c-8e4f-3b5d7f9b1c62",
    title: "Speed up the test suite",
    prompt: "Which tests take the longest, and how can we speed them up?",
    status: "succeeded",
  },
  {
    id: "1d3f5b7d-9e1a-4c3e-b5f7-9b1d3f5b7d06",
    runId: "a1c3e5a7-9c1e-4b3d-a5f7-1d3f5b7d9f40",
    messageId: "2e4a6c8e-1f3b-4d5f-9a7c-5e7a9c1e3a84",
    title: "Triage open issues",
    prompt: "Group the open issues by area and suggest priorities.",
    status: "succeeded",
  },
  {
    id: "9f1b3d5f-7a9c-4e1a-8c3e-5a7c9e1a3c28",
    runId: "4a6c8e1a-3c5e-4f7b-9d1f-7b9d1f3b5d62",
    messageId: "5c7e9a1c-3e5a-4b7d-8f9b-1d3f5b7d9b06",
    title: "Bump dependencies",
    prompt: "Update the dependencies that have new minor versions.",
    status: "succeeded",
  },
] as const;

export async function seedLocalDatabase(database: D1Database) {
  const db = drizzle(database);
  const [operator] = await db
    .select({ id: users.id, email: users.email })
    .from(authAccounts)
    .innerJoin(users, eq(users.id, authAccounts.userId))
    .where(
      and(
        eq(authAccounts.providerId, "github"),
        eq(authAccounts.accountId, seedGithubId),
      ),
    );
  if (operator) {
    if (operator.id !== ownerId || operator.email !== email)
      throw new Error(
        "The seed operator ID is already assigned to another user.",
      );
    // The account and all its sample data are created in a single D1 batch.
    return ownerId;
  }

  const now = Date.now();
  const createdAt = new Date(now);
  const completed = conversations[0];
  // A minute apart, so the lists keep the order above.
  const timed = conversations.map((conversation, index) => ({
    ...conversation,
    at: now - index * 60_000,
  }));
  await db.batch([
    db.insert(users).values({
      id: ownerId,
      name: "Seed Operator",
      email,
      emailVerified: true,
      createdAt,
      updatedAt: createdAt,
    }),
    db.insert(authAccounts).values({
      id: "68cd8d8b-573c-4583-8f0a-358402fb95f7",
      providerId: "github",
      accountId: seedGithubId,
      userId: ownerId,
      createdAt,
      updatedAt: createdAt,
    }),
    db.insert(projects).values(
      [sampleProject, emptyProject].map(({ name, ...config }) => ({
        id: config.id,
        name,
        ownerId,
        repositoryId: config.repositoryId,
        config: JSON.stringify(config),
        createdAt: now,
        updatedAt: now,
        updatedBy: ownerId,
      })),
    ),
    db.insert(routines).values({
      id: "978fb167-ce30-4e51-b893-db0daaec45e9",
      projectId: sampleProject.id,
      config: JSON.stringify(routineConfig),
      createdAt: now,
      updatedAt: now,
      updatedBy: ownerId,
    }),
    db.insert(sessions).values(
      timed.map(({ id, title, at }) => ({
        id,
        title,
        titleGenerated: true,
        ownerId,
        projectId: sampleProject.id,
        createdAt: at,
        updatedAt: at,
      })),
    ),
    db.insert(sessionMessages).values(
      timed.map(({ id, messageId, prompt, at }) => ({
        id: messageId,
        sessionId: id,
        seq: 1,
        authorKind: "user" as const,
        body: prompt,
        createdAt: at,
      })),
    ),
    db.insert(runs).values(
      timed.map(({ id, runId, messageId, status, at }) => ({
        id: runId,
        sessionId: id,
        startMessageId: messageId,
        status,
        executionContext,
        errorCode: status === "failed" ? "agent_failed" : null,
        deadlineAt: at + 60_000,
        createdAt: at,
        finishedAt: at,
      })),
    ),
    db.insert(sessionMessages).values({
      id: "61f3ef9b-1729-44c3-9e23-0b1e4d1543bb",
      sessionId: completed.id,
      runId: completed.runId,
      seq: 2,
      authorKind: "agent",
      body: "## Release checklist\n\n1. Run the test suite.\n2. Review the changelog.\n3. Verify the package in a clean environment.",
      createdAt: now,
    }),
  ]);
  return ownerId;
}
