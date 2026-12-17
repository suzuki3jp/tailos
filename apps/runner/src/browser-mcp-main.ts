import { runBrowserMcp } from "@/browser-mcp.ts";

// The Agent starts this as its `playwright` MCP server; see browser-mcp.ts.
const outputDirectory = process.argv[2];
if (!outputDirectory) throw new Error("An output directory is required");
void runBrowserMcp(outputDirectory).then((code) => {
  process.exitCode = code;
});
