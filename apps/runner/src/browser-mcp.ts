import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import {
  browserCdpUrl,
  devServerDomain,
  devServerHost,
  devServerPorts,
} from "@tailos/core/browser";

/** The MCP server name, which the Agent's tool names include. */
export const browserServerName = "playwright";

// Where the image installs them; see the Dockerfile.
const browserMcpPath = "/app/browser-mcp.cjs";
const playwrightMcpPath =
  "/opt/tailos-browser/node_modules/@playwright/mcp/cli.js";

/**
 * Starts the Tailos proxy in front of Playwright MCP, which saves the files
 * it names itself, such as screenshots, in the output directory.
 */
export const browserMcpServer = (outputDirectory: string) => ({
  command: process.execPath,
  args: [browserMcpPath, outputDirectory],
});

const ports = devServerPorts.join(", ");
const example = `http://${devServerHost(5173)}`;

/** What the Agent learns about the browser from the server itself. */
export const browserInstructions = [
  "Tailos: this browser runs in Cloudflare Browser Run, outside the container that holds your work. Use it to check web pages as a person sees and uses them, not to search the web: use your search tools for that.",
  `To open a dev server you started in the container, listen on one of the ports ${ports} and open http://<port>.${devServerDomain}, such as ${example}. The browser cannot open localhost or any other port. If the page calls an API or another server on a different port, configure that URL in the same form.`,
  "Dev server pages opened this way are not secure contexts: Secure cookies, crypto.subtle and service workers do not work there.",
  "Your commands can connect to the same browser over CDP at $TAILOS_BROWSER_CDP_URL.",
].join("\n\n");

const navigateNote = `\n\nTailos: open dev servers in the container at http://<port>.${devServerDomain} on ports ${ports}, such as ${example}, not at localhost. Use this browser to check pages, not to search the web.`;

type Message = {
  id?: string | number;
  method?: string;
  result?: Record<string, unknown>;
};

/**
 * Passes MCP messages through, adding Tailos's notes to the answers to
 * `initialize` and `tools/list`.
 */
export function createBrowserMcpRelay() {
  const asked = new Map<string | number, string>();
  const parse = (line: string): Message | undefined => {
    try {
      const message: unknown = JSON.parse(line);
      return message && typeof message === "object" && !Array.isArray(message)
        ? message
        : undefined;
    } catch {
      return undefined;
    }
  };
  return {
    fromClient(line: string) {
      const message = parse(line);
      if (
        message?.id !== undefined &&
        (message.method === "initialize" || message.method === "tools/list")
      )
        asked.set(message.id, message.method);
      return line;
    },
    fromServer(line: string) {
      const message = parse(line);
      if (message?.id === undefined || message.method !== undefined)
        return line;
      const method = asked.get(message.id);
      asked.delete(message.id);
      const result = message.result;
      if (!result) return line;
      if (method === "initialize") {
        const own =
          typeof result.instructions === "string"
            ? `${result.instructions}\n\n`
            : "";
        result.instructions = own + browserInstructions;
      } else if (method === "tools/list" && Array.isArray(result.tools)) {
        for (const tool of result.tools as {
          name?: unknown;
          description?: unknown;
        }[])
          if (tool.name === "browser_navigate")
            tool.description = `${typeof tool.description === "string" ? tool.description : ""}${navigateNote}`;
      } else return line;
      return JSON.stringify(message);
    },
  };
}

/** Runs the proxy over stdio, with Playwright MCP as its child. */
export async function runBrowserMcp(
  outputDirectory: string,
  {
    input = process.stdin,
    output = process.stdout,
    server = [playwrightMcpPath],
  }: { input?: Readable; output?: Writable; server?: string[] } = {},
) {
  await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  const child = spawn(
    process.execPath,
    [
      ...server,
      "--cdp-endpoint",
      browserCdpUrl,
      "--output-dir",
      outputDirectory,
      // Other tools, such as publishing an image, take the paths it answers
      // with, and need not run in the same directory.
      "--file-paths",
      "absolute",
    ],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const relay = createBrowserMcpRelay();
  // What is sent after Playwright MCP has ended goes nowhere.
  child.stdin.on("error", () => {});
  const requests = createInterface({ input, crlfDelay: Infinity })
    .on("line", (line) => child.stdin.write(`${relay.fromClient(line)}\n`))
    .on("close", () => child.stdin.end());
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on(
    "line",
    (line) => output.write(`${relay.fromServer(line)}\n`),
  );
  // Closed once its last answer has been read.
  const [code] = (await once(child, "close")) as [number | null];
  // Ending too lets the Agent see the server is gone, rather than wait for
  // answers that will not come.
  requests.close();
  output.end();
  return code ?? 1;
}
