import { inspectionMcpUrl } from "@tailos/core/inspection";

/**
 * The MCP server name, which the Agent's tool names include. Claude Code
 * already has a `tailos` server, for the GitHub tool.
 */
export const inspectionServerName = "tailos_inspect";

/** Reads Tailos data as the Session's owner; it needs no credential. */
export const inspectionMcpServer = {
  type: "http",
  url: inspectionMcpUrl,
} as const;
