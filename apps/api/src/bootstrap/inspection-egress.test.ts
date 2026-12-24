import { expect, test, vi, type TestContext } from "vitest";
import type { Bindings } from "@/bindings.ts";
import app from "@/bootstrap/http.ts";
import { inspectFromTurn } from "@/bootstrap/inspection-egress.ts";
import { issueMcpKey } from "@/application/auth/mcp-key.ts";
import { d1McpKeys } from "@/infrastructure/d1/mcp-keys.ts";
import {
  inspectionFixture,
  listings,
  mcpMessage,
  mcpRequest,
  readsById,
} from "@/presentation/mcp/testing.ts";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
}));

const internalUrl = "http://mcp.tailos.internal/mcp";

/** Both ways in: a key from outside, and a Turn's container. */
async function setup(t: TestContext) {
  const fixture = await inspectionFixture(t);
  const { env, operator, own } = fixture;
  const issued = await issueMcpKey(d1McpKeys(env.DB), operator.id, "Test", 1);
  const agentWorking = vi.fn(async () => true);
  const getByName = vi.fn((_sessionId: string) => ({ agentWorking }));
  const inside = { ...env, RUNNER: { getByName } } as unknown as Bindings;
  const ways = {
    key: (method: string, params?: Record<string, unknown>) =>
      Promise.resolve(
        app.fetch(
          mcpRequest(`${env.TAILOS_PUBLIC_ORIGIN}/mcp`, method, params, {
            headers: { Authorization: `Bearer ${issued!.token}` },
          }),
          env,
        ),
      ),
    turn: (
      method: string,
      params?: Record<string, unknown>,
      headers?: Record<string, string>,
    ) =>
      inspectFromTurn(
        mcpRequest(internalUrl, method, params, { headers }),
        inside,
        own.sessionId,
      ),
  };
  return { ...fixture, ways, agentWorking, getByName, inside };
}

test("both ways in offer the same read-only tools and the same answers", async (t) => {
  const { ways, own } = await setup(t);
  const [outside, inside] = await Promise.all(
    [ways.key, ways.turn].map(async (send) =>
      mcpMessage(await send("tools/list")),
    ),
  );
  expect(inside.result.tools).toEqual(outside.result.tools);
  const tools: { name: string; annotations: { readOnlyHint: boolean } }[] =
    inside.result.tools;
  expect(tools.every(({ annotations }) => annotations.readOnlyHint)).toBe(true);
  const reads: [string, object][] = [
    ...listings.map((name): [string, object] => [name, {}]),
    ...readsById(own),
  ];
  // A new tool must be added to the ownership test below.
  expect(new Set(tools.map(({ name }) => name))).toEqual(
    new Set(reads.map(([name]) => name)),
  );
  for (const [name, args] of reads) {
    const params = { name, arguments: args };
    const [a, b] = await Promise.all([
      mcpMessage(await ways.key("tools/call", params)),
      mcpMessage(await ways.turn("tools/call", params)),
    ]);
    expect(b.result, name).toEqual(a.result);
    expect(b.result.structuredContent.error, name).not.toBe("not_found");
  }
});

test("neither way in reads another owner's data, or their files", async (t) => {
  const { env, ways, other, secret, installationId } = await setup(t);
  const get = vi.spyOn(env.RUN_ARTIFACTS, "get");
  for (const send of [ways.key, ways.turn]) {
    for (const [name, args] of readsById(other)) {
      const { result } = await mcpMessage(
        await send("tools/call", { name, arguments: args }),
      );
      expect(result.structuredContent, name).toEqual({ error: "not_found" });
      expect(result.isError).toBe(true);
    }
    const filters: [string, object][] = [
      ["list_sessions", { projectId: other.projectId }],
      ["list_sessions", { routineId: other.routineId }],
      ["list_runs", { sessionId: other.sessionId }],
      ["list_runs", { projectId: other.projectId }],
      ["list_traces", { runId: other.runId }],
    ];
    for (const [name, args] of filters) {
      const { result } = await mcpMessage(
        await send("tools/call", { name, arguments: args }),
      );
      expect(result.structuredContent.items, name).toEqual([]);
    }
    for (const name of listings) {
      const text = await (
        await send("tools/call", { name, arguments: {} })
      ).text();
      for (const hidden of [
        ...Object.values(other),
        "other-owner",
        secret,
        String(installationId),
        "private-key/",
      ])
        expect(text, name).not.toContain(hidden);
    }
  }
  expect(get).not.toHaveBeenCalled();
});

test("a Turn reads as its Session's owner, whatever its request claims", async (t) => {
  const { ways, own, other, getByName, inside } = await setup(t);
  const { result } = await mcpMessage(
    await ways.turn(
      "tools/call",
      { name: "list_runs", arguments: {} },
      {
        Authorization: "Bearer tailos_read_" + "x".repeat(43),
        Cookie: "session=other",
        "X-Session-Id": other.sessionId,
      },
    ),
  );
  expect(
    result.structuredContent.items.map(({ id }: { id: string }) => id),
  ).toEqual([own.runId]);
  expect(getByName).toHaveBeenCalledExactlyOnceWith(own.sessionId);

  const elsewhere = await inspectFromTurn(
    mcpRequest("http://mcp.tailos.internal/other", "tools/list"),
    inside,
    own.sessionId,
  );
  expect(elsewhere.status).toBe(404);
  const listening = await inspectFromTurn(
    new Request(internalUrl),
    inside,
    own.sessionId,
  );
  expect(listening.status).toBe(405);
});

test("nothing is read outside a Turn, or when its state is unknown", async (t) => {
  const { env, ways, agentWorking, inside } = await setup(t);
  agentWorking.mockResolvedValueOnce(false);
  expect((await ways.turn("tools/list")).status).toBe(403);
  agentWorking.mockRejectedValueOnce(new Error("Runner unavailable"));
  expect((await ways.turn("tools/list")).status).toBe(403);
  // Without a Runner, and for a Session that does not exist.
  for (const [bindings, sessionId] of [
    [env, "any"],
    [inside, crypto.randomUUID()],
  ] as const)
    expect(
      (
        await inspectFromTurn(
          mcpRequest(internalUrl, "tools/list"),
          bindings as Bindings,
          sessionId,
        )
      ).status,
    ).toBe(403);
});
