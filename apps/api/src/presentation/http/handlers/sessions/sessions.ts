import { maxPromptLength } from "@tailos/core/runner";
import { agentEngines, supportsSelection } from "@tailos/core/models";
import {
  createSession,
  type SessionStore,
} from "@/application/sessions/create-session.ts";
import {
  startSessionFromMessage,
  type StartSessionDeps,
} from "@/application/sessions/start-session.ts";
import {
  continueSession,
  type ContinueSessionDeps,
} from "@/application/sessions/continue-session.ts";
import type {
  createOperatorAuth,
  OperatorEnv,
} from "@/presentation/http/middlewares/operator.ts";
import { jsonInput } from "@/presentation/http/middlewares/json-input.ts";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";
import * as v from "valibot";
import {
  listSessions,
  sessionListInput,
  type SessionListStore,
} from "@/application/sessions/list-sessions.ts";

import {
  smokeAuth,
  smokeOwnerId,
} from "@/presentation/http/middlewares/smoke-auth.ts";
import { type Bindings } from "@/bindings.ts";

const sessionInput = v.strictObject({
  messages: v.pipe(
    v.array(
      v.pipe(
        v.string(),
        v.trim(),
        v.minLength(1),
        v.maxLength(maxPromptLength),
      ),
    ),
    v.minLength(1),
    v.maxLength(20),
  ),
});

const startInput = v.strictObject({
  requestId: v.pipe(v.string(), v.uuid()),
  message: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1),
    v.maxLength(maxPromptLength),
  ),
  engine: v.optional(v.picklist(agentEngines)),
  model: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(100))),
  effort: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(50))),
});

const routineId = v.pipe(v.string(), v.uuid());

/** An image attached to a reply, as its owner sees it. */
export type SessionImage = {
  body: BodyInit;
  contentType: string;
  size?: number;
};

/** What a send answers when the owner has not connected the provider. */
const notConnected = {
  codex: "codex_not_connected",
  claude: "claude_not_connected",
} as const;

export function createSessionRoutes<
  Detail extends { session: { projectId: string | null } },
>(
  store: (env: Bindings) => SessionStore<Detail> &
    SessionListStore & {
      markSeen(id: string, ownerId: string, updatedAt: number): Promise<void>;
      projectName(id: string, ownerId: string): Promise<string | null>;
      /** An image attached to a reply in a Session the owner has, or null. */
      image?(
        ownerId: string,
        sessionId: string,
        imageId: string,
      ): Promise<SessionImage | null>;
    },
  operatorAuth: ReturnType<typeof createOperatorAuth>,
  start?: {
    deps(env: Bindings): StartSessionDeps;
    scheduleRun(env: Bindings): ((id: string) => Promise<void>) | undefined;
    /** Sending to an existing Session from its page. */
    continueDeps?(env: Bindings): ContinueSessionDeps;
  },
) {
  const sessionRoutes = new Hono<{ Bindings: Bindings }>();

  sessionRoutes.use("*", smokeAuth);

  sessionRoutes.post("/", bodyLimit({ maxSize: 128 * 1024 }), async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = v.safeParse(sessionInput, body);
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);

    const id = await createSession(
      store(c.env),
      smokeOwnerId,
      parsed.output.messages,
    );
    return c.json({ id }, 201);
  });

  sessionRoutes.get("/:id", async (c) => {
    const detail = await store(c.env).read(c.req.param("id"), smokeOwnerId);
    return detail ? c.json(detail) : c.notFound();
  });

  const userSessionRoutes = new Hono<OperatorEnv>()
    .use("*", operatorAuth)
    .get(
      "/",
      validator(
        "query",
        (query: { cursor?: string; limit?: string; excludeRoutine?: "true" }) =>
          query,
      ),
      async (c) => {
        const input = sessionListInput(new URL(c.req.url).searchParams);
        if (!input) return c.json({ error: "invalid_input" as const }, 400);
        return c.json(
          await listSessions(store(c.env), c.var.operatorUserId, input),
        );
      },
    )
    .post(
      "/:id/seen",
      bodyLimit({ maxSize: 1024 }),
      jsonInput(
        v.strictObject({
          updatedAt: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
        }),
      ),
      async (c) => {
        await store(c.env).markSeen(
          c.req.param("id"),
          c.var.operatorUserId,
          c.req.valid("json").updatedAt,
        );
        return c.body(null, 204);
      },
    )
    .get("/:id", async (c) => {
      const owner = c.var.operatorUserId;
      const sessions = store(c.env);
      const detail = await sessions.read(c.req.param("id"), owner);
      if (!detail) return c.json({ error: "not_found" as const }, 404);
      const { projectId } = detail.session;
      const projectName =
        projectId === null
          ? null
          : await sessions.projectName(projectId, owner);
      return c.json({ ...detail, projectName });
    })
    .get("/:id/images/:imageId", async (c) => {
      const image = await store(c.env).image?.(
        c.var.operatorUserId,
        c.req.param("id"),
        c.req.param("imageId"),
      );
      if (!image) return c.json({ error: "not_found" as const }, 404);
      return c.body(image.body as ReadableStream, 200, {
        "Content-Type": image.contentType,
        ...(image.size !== undefined && { "Content-Length": `${image.size}` }),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      });
    });

  const projectSessionRoutes = new Hono<OperatorEnv>()
    .post(
      "/",
      operatorAuth,
      bodyLimit({ maxSize: 32 * 1024 }),
      validator("json", (value: v.InferInput<typeof startInput>, c) => {
        const parsed = v.safeParse(startInput, value);
        if (!parsed.success)
          return c.json({ error: "invalid_input" as const }, 400);
        const unsupported = supportsSelection(
          parsed.output.engine ?? "codex",
          parsed.output.model,
          parsed.output.effort,
        );
        return unsupported
          ? c.json({ error: unsupported }, 400)
          : parsed.output;
      }),
      async (c) => {
        const projectId = c.req.param("projectId");
        if (!projectId || !start)
          return c.json({ error: "not_found" as const }, 404);
        const result = await startSessionFromMessage(
          {
            ...c.req.valid("json"),
            ownerId: c.var.operatorUserId,
            projectId,
            diagnostics: c.get("diagnosticRequest"),
          },
          start.deps(c.env),
        ).catch(() => null);
        if (!result)
          return c.json({ error: "session_unavailable" as const }, 503);
        if (result.status === "project_not_found")
          return c.json({ error: "not_found" as const }, 404);
        if (result.status === "not_connected")
          return c.json({ error: notConnected[result.engine] }, 409);
        await start
          .scheduleRun(c.env)?.(result.runId)
          .catch(() => {
            // The committed D1 row remains due for the scheduled recovery sweep.
          });
        return c.json(
          { sessionId: result.sessionId, runId: result.runId, projectId },
          201,
        );
      },
    )
    .post(
      "/:id/messages",
      operatorAuth,
      bodyLimit({ maxSize: 32 * 1024 }),
      // The Session's own Model Provider decides what may be chosen.
      jsonInput(startInput),
      async (c) => {
        const projectId = c.req.param("projectId");
        const deps = start?.continueDeps?.(c.env);
        if (!projectId || !start || !deps)
          return c.json({ error: "not_found" as const }, 404);
        const result = await continueSession(
          {
            ...c.req.valid("json"),
            ownerId: c.var.operatorUserId,
            projectId,
            sessionId: c.req.param("id"),
          },
          deps,
        ).catch(() => null);
        if (!result)
          return c.json({ error: "session_unavailable" as const }, 503);
        if (result.status === "not_found")
          return c.json({ error: "not_found" as const }, 404);
        if (result.status === "not_connected")
          return c.json({ error: notConnected[result.engine] }, 409);
        if (result.status === "provider_fixed")
          return c.json({ error: "session_provider_fixed" as const }, 409);
        if (result.status === "unsupported_selection")
          return c.json({ error: result.error }, 400);
        // Messages wait for nothing here: a working Session cannot take one.
        if (result.status === "busy")
          return c.json({ error: "session_busy" as const }, 409);
        await start
          .scheduleRun(c.env)?.(result.runId)
          .catch(() => {
            // The committed D1 row remains due for the scheduled recovery sweep.
          });
        return c.json({ runId: result.runId }, 201);
      },
    )
    .get(
      "/",
      operatorAuth,
      validator(
        "query",
        (query: {
          limit?: string;
          cursor?: string;
          routineId?: string;
          excludeRoutine?: "true";
        }) => query,
      ),
      async (c) => {
        // Preserve repeated keys so the shared parser can reject them.
        const query = new URL(c.req.url).searchParams;
        const input = sessionListInput(query);
        const projectId = c.req.param("projectId");
        const routineIds = query.getAll("routineId");
        if (
          !input ||
          !projectId ||
          (input.excludeRoutine && routineIds.length > 0) ||
          routineIds.length > 1 ||
          routineIds.some((id) => !v.safeParse(routineId, id).success)
        )
          return c.json({ error: "invalid_input" as const }, 400);
        return c.json(
          await listSessions(
            store(c.env),
            c.var.operatorUserId,
            input,
            projectId,
            routineIds[0],
          ),
        );
      },
    )
    .get("/:id", operatorAuth, async (c) => {
      const projectId = c.req.param("projectId");
      if (!projectId) return c.json({ error: "not_found" as const }, 404);
      const owner = c.var.operatorUserId;
      const sessions = store(c.env);
      const [detail, projectName] = await Promise.all([
        sessions.read(c.req.param("id"), owner, projectId),
        sessions.projectName(projectId, owner),
      ]);
      return detail
        ? c.json({ detail, projectName })
        : c.json({ error: "not_found" as const }, 404);
    });

  return { sessionRoutes, userSessionRoutes, projectSessionRoutes };
}
