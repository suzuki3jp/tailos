import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import type { InspectionStore } from "@/application/inspection/inspection.ts";
import { readTool, type Inspection } from "./read-tool.ts";
import { diagnosticTools } from "./tools/diagnostics.ts";
import { projectTools } from "./tools/projects.ts";
import { runTools } from "./tools/runs.ts";
import { sessionTools } from "./tools/sessions.ts";
import { instructions, usage } from "./usage.ts";

function inspectionServer(store: InspectionStore, ownerId: string) {
  const server = new McpServer(
    { name: "tailos", version: "0.2.0" },
    { instructions, maxToolInputElements: 32 },
  );
  server.registerResource(
    "usage",
    "tailos://usage",
    {
      mimeType: "application/json",
      description:
        "Tailos concepts, how to investigate a Run, and what is recorded.",
    },
    async () => ({
      contents: [
        {
          uri: "tailos://usage",
          mimeType: "application/json",
          text: JSON.stringify(usage),
        },
      ],
    }),
  );
  const inspection: Inspection = { server, store, ownerId };
  readTool(
    inspection,
    "get_usage",
    "Start here: Tailos concepts, how to find why a Run failed, paging, and what is not recorded.",
    {},
    async () => usage,
  );
  readTool(
    inspection,
    "get_account",
    "Get your account's name, whether Codex and Claude are connected, and the names and expiry of its MCP keys. Never returns credentials.",
    {},
    () => store.account(ownerId),
  );
  projectTools(inspection);
  sessionTools(inspection);
  runTools(inspection);
  diagnosticTools(inspection);
  return server;
}

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

/**
 * Answers an MCP request with the data of one owner. Every way in uses this:
 * it only decides the owner first, so all of them offer the same tools.
 */
export async function serveInspection(
  request: Request,
  store: InspectionStore,
  ownerId: string,
): Promise<Response> {
  if (request.method !== "POST")
    return Response.json(
      { error: "method_not_allowed" },
      { status: 405, headers: { ...responseHeaders, Allow: "POST" } },
    );
  // One protocol server per request: the owner cannot leak between concurrent
  // callers. The SDK owns JSON-RPC and compatibility between versions.
  const response = await createMcpHandler(
    () => inspectionServer(store, ownerId),
    {
      legacy: "stateless",
      maxRequestBodySize: 32 * 1024,
      maxSubscriptions: 0,
    },
  ).fetch(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(responseHeaders))
    headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}
