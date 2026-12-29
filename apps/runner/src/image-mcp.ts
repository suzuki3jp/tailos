/** The MCP server name, which the Agent's tool names include. */
export const imageServerName = "tailos_images";

/** Where the image installs it; see the Dockerfile. */
const imageMcpPath = "/app/image-mcp.cjs";

/**
 * Sends images for Tailos to attach to the reply and, in a Turn with a
 * repository, to publish; it needs no credential. The server itself is a
 * bundle of its own: importing it here would add its MCP SDK to the Runner's
 * bundle.
 */
export const imageMcpServer = (repository: boolean) => ({
  command: process.execPath,
  args: repository ? [imageMcpPath, "--publish"] : [imageMcpPath],
});
