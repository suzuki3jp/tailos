/**
 * Where a Turn's Agent reads Tailos data over MCP. The API intercepts it in
 * the container and knows the Session from that, so no key is needed there.
 */
export const inspectionHost = "mcp.tailos.internal";

/** The Streamable HTTP endpoint given to Codex and Claude Code. */
export const inspectionMcpUrl = `http://${inspectionHost}/mcp`;
