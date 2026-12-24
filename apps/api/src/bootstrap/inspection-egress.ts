import { inspectionMcpUrl } from "@tailos/core/inspection";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { Bindings } from "@/bindings.ts";
import type { InspectionMcpProps } from "@/infrastructure/cloudflare/runner-container.ts";
import { sessionOwner } from "@/infrastructure/d1/sessions.ts";
import { inspectionStore } from "@/infrastructure/inspection.ts";
import { serveInspection } from "@/presentation/mcp/server.ts";

const refused = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

/**
 * Lets in the Agent of a Session's current Turn, with the access of the
 * Session's owner. The Session comes from whose container the request left:
 * nothing in the request is used to decide the owner.
 */
export async function inspectFromTurn(
  request: Request,
  env: Bindings,
  sessionId: string,
): Promise<Response> {
  // Interception matches the host only.
  if (request.url !== inspectionMcpUrl)
    return refused(404, `Tailos serves only ${inspectionMcpUrl} here.`);
  const working = await env.RUNNER?.getByName(sessionId)
    .agentWorking()
    .catch(() => false);
  const ownerId = working ? await sessionOwner(env.DB, sessionId) : null;
  if (!ownerId)
    return refused(
      403,
      "Tailos data can be read only while the Agent works on a Turn.",
    );
  return serveInspection(request, inspectionStore(env), ownerId);
}

/** Receives the container's intercepted MCP requests. */
export class InspectionMcpEgress extends WorkerEntrypoint<
  Bindings,
  InspectionMcpProps
> {
  override fetch(request: Request) {
    return inspectFromTurn(request, this.env, this.ctx.props.sessionId);
  }
}
