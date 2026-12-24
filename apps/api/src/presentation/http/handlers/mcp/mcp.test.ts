import { createHash } from "node:crypto";
import { expect, test, type TestContext } from "vitest";
import app from "@/bootstrap/http.ts";
import {
  createTestOperator,
  testLoginBindings,
} from "@/infrastructure/auth/testing.ts";
import { d1McpKeys } from "@/infrastructure/d1/mcp-keys.ts";
import { createTestBindings } from "@/infrastructure/d1/testing.ts";
import { mcpMessage, mcpRequest } from "@/presentation/mcp/testing.ts";

const key = "tailos_read_" + "x".repeat(43);
const digest = createHash("sha256").update(key).digest("hex");

async function setup(t: TestContext) {
  const bindings = await createTestBindings(t);
  const env = { ...bindings, ...testLoginBindings(bindings.DB) };
  const operator = await createTestOperator(env);
  const keyId = crypto.randomUUID();
  await d1McpKeys(env.DB).create(operator.id, {
    id: keyId,
    name: "Test",
    prefix: key.slice(0, 20),
    sha256: digest,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  });
  const url = env.TAILOS_PUBLIC_ORIGIN + "/mcp";
  const send = async (
    method: string,
    params: Record<string, unknown> = {},
    legacy = false,
  ) =>
    app.fetch(
      mcpRequest(url, method, params, {
        legacy,
        headers: { Authorization: `Bearer ${key}` },
      }),
      env,
    );
  return { env, operator, keyId, url, send };
}

test("MCP requires its own unexpired, owner-bound key and validates the origin and method", async (t) => {
  const f = await setup(t);
  const send = (
    env = f.env,
    headers: Record<string, string> = {},
    method = "POST",
  ) =>
    app.request(
      f.url,
      { method, headers: { Authorization: `Bearer ${key}`, ...headers } },
      env,
    );
  expect((await send({ ...f.env, BETTER_AUTH_SECRET: "" })).status).toBe(404);
  expect(
    (
      await send(f.env, {
        Authorization: "Bearer tailos_read_" + "y".repeat(43),
      })
    ).status,
  ).toBe(401);
  expect(
    (
      await send(f.env, {
        Authorization: "Bearer wrong",
        Cookie: f.operator.cookie,
      })
    ).status,
  ).toBe(401);
  expect(
    (await send(f.env, { Authorization: "", Cookie: f.operator.cookie }))
      .status,
  ).toBe(401);
  await f.env.DB.prepare("UPDATE mcp_keys SET expires_at = ? WHERE id = ?")
    .bind(Date.now() - 1, f.keyId)
    .run();
  expect((await send()).status).toBe(401);
  await f.env.DB.prepare("UPDATE mcp_keys SET expires_at = ? WHERE id = ?")
    .bind(Date.now() + 60_000, f.keyId)
    .run();
  expect((await send(f.env, { Origin: "https://other.example" })).status).toBe(
    403,
  );
  expect(
    (await send({ ...f.env, TAILOS_PUBLIC_ORIGIN: "https://other.example" }))
      .status,
  ).toBe(404);
  for (const method of ["GET", "DELETE"]) {
    const response = await send(f.env, {}, method);
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  }
  const unauth = await send(f.env, { Authorization: "" });
  expect(unauth.headers.get("WWW-Authenticate")).toContain("Bearer");
  expect(unauth.headers.get("Cache-Control")).toBe("private, no-store");
  await f.env.DB.prepare("DELETE FROM auth_accounts WHERE user_id = ?")
    .bind(f.operator.id)
    .run();
  expect((await send()).status).toBe(401);
});

test("modern and legacy clients discover the same read-only tools and usage", async (t) => {
  const { send } = await setup(t);
  const modern = await mcpMessage(await send("tools/list"));
  const initialized = await mcpMessage(
    await send(
      "initialize",
      {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "legacy", version: "1" },
      },
      true,
    ),
  );
  expect(initialized.result.protocolVersion).toBe("2025-11-25");
  expect(initialized.result.instructions).toContain("get_usage");
  const legacy = await mcpMessage(await send("tools/list", {}, true));
  const names = (listed: { result: { tools: { name: string }[] } }) =>
    listed.result.tools.map(({ name }) => name);
  expect(names(modern)).toEqual(names(legacy));

  const usage = await send("tools/call", { name: "get_usage", arguments: {} });
  expect(usage.headers.get("Cache-Control")).toBe("private, no-store");
  expect(
    (await mcpMessage(usage)).result.structuredContent.limits.capture,
  ).toContain("does not prove");
  const invalid = await mcpMessage(
    await send("tools/call", {
      name: "list_sessions",
      arguments: { limit: 1000 },
    }),
  );
  expect(invalid.result.isError).toBe(true);
  const unsupported = await mcpMessage(
    await send("tools/call", {
      name: "start_run",
      arguments: { runId: crypto.randomUUID() },
    }),
  );
  expect(unsupported.result).toBeUndefined();
  expect(unsupported.error.code).toBe(-32602);
  const oversized = await send("tools/call", {
    name: "get_usage",
    arguments: { extra: "x".repeat(33 * 1024) },
  });
  expect(oversized.status).toBe(413);
});
