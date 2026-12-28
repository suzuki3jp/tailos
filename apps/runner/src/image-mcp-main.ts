import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createImageMcp } from "@/image-tool.ts";

// The Agent starts this as its `tailos_images` MCP server; see image-tool.ts.
// A Turn with a repository passes --publish.
const publish = process.argv.includes("--publish");
serveStdio(() => createImageMcp({ publish }));
