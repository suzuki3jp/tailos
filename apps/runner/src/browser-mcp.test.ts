import { mkdtemp, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { expect, test } from "vitest";
import {
  browserInstructions,
  createBrowserMcpRelay,
  runBrowserMcp,
} from "@/browser-mcp.ts";

const line = (message: unknown) => JSON.stringify(message);

test("adds Tailos's notes only to the answers to initialize and tools/list", () => {
  const relay = createBrowserMcpRelay();
  relay.fromClient(line({ jsonrpc: "2.0", id: 1, method: "initialize" }));
  relay.fromClient(line({ jsonrpc: "2.0", id: "t", method: "tools/list" }));
  relay.fromClient(line({ jsonrpc: "2.0", id: 2, method: "tools/call" }));

  // A request from the server that reuses a client's id is not an answer.
  const roots = line({ jsonrpc: "2.0", id: 1, method: "roots/list" });
  expect(relay.fromServer(roots)).toBe(roots);

  const initialized = JSON.parse(
    relay.fromServer(
      line({ jsonrpc: "2.0", id: 1, result: { instructions: "Own." } }),
    ),
  );
  expect(initialized.result.instructions).toBe(
    `Own.\n\n${browserInstructions}`,
  );

  const listed = JSON.parse(
    relay.fromServer(
      line({
        jsonrpc: "2.0",
        id: "t",
        result: {
          tools: [
            { name: "browser_navigate", description: "Navigate to a URL" },
            { name: "browser_click", description: "Click" },
          ],
        },
      }),
    ),
  );
  expect(listed.result.tools[0].description).toMatch(
    /^Navigate to a URL\n\nTailos: .*http:\/\/5173\.dev\.tailos\.internal/,
  );
  expect(listed.result.tools[1].description).toBe("Click");

  // Everything else passes as it came.
  for (const other of [
    line({ jsonrpc: "2.0", id: 2, result: { content: [] } }),
    line({ jsonrpc: "2.0", id: 1, result: { instructions: "Again" } }),
    line({ jsonrpc: "2.0", method: "notifications/tools/list_changed" }),
    "not json",
  ])
    expect(relay.fromServer(other)).toBe(other);
});

test("tells the Agent how to open dev servers and what not to use the browser for", () => {
  expect(browserInstructions).toContain("not to search the web");
  expect(browserInstructions).toContain(
    "3000, 3001, 4173, 4200, 4321, 5173, 8000, 8787",
  );
  expect(browserInstructions).toContain("http://<port>.dev.tailos.internal");
  expect(browserInstructions).toContain("$TAILOS_BROWSER_CDP_URL");
});

test("relays the pinned Playwright MCP with the notes added", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "tailos-browser-mcp-"));
  t.onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const playwrightMcp = join(
    dirname(
      createRequire(import.meta.url).resolve("@playwright/mcp/package.json"),
    ),
    "cli.js",
  );
  const input = new PassThrough();
  const output = new PassThrough();
  const exited = runBrowserMcp(join(directory, "browser"), {
    input,
    output,
    server: [playwrightMcp],
  });
  const answers = createInterface({ input: output })[Symbol.asyncIterator]();
  const answered = async (id: number) => {
    for (;;) {
      const { value, done } = await answers.next();
      if (done) throw new Error(`No answer to ${id}`);
      const message = JSON.parse(value);
      if (message.id === id && !message.method)
        return message as { result: Record<string, unknown> };
    }
  };

  input.write(
    line({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "0" },
      },
    }) + "\n",
  );
  const initialized = await answered(1);
  expect(initialized.result.instructions).toBe(browserInstructions);
  input.write(
    line({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n",
  );
  input.write(line({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n");
  const { tools } = (await answered(2)).result as {
    tools: { name: string; description: string }[];
  };
  // The tools the notes and the Agent's instructions rely on.
  expect(tools.map(({ name }) => name)).toEqual(
    expect.arrayContaining([
      "browser_navigate",
      "browser_snapshot",
      "browser_take_screenshot",
    ]),
  );
  expect(
    tools.find(({ name }) => name === "browser_navigate")!.description,
  ).toContain("Tailos: open dev servers");
  // The output directory is ready before the first screenshot.
  expect((await stat(join(directory, "browser"))).isDirectory()).toBe(true);

  // The Agent closing the connection ends Playwright MCP too.
  input.end();
  expect(await exited).toBe(0);
}, 30_000);

test("ends when Playwright MCP does, answering nothing more", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "tailos-browser-mcp-"));
  t.onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const input = new PassThrough();
  const output = new PassThrough();
  // Crashes on the first request it reads.
  const exited = runBrowserMcp(join(directory, "browser"), {
    input,
    output,
    server: ["-e", "process.stdin.once('data', () => process.exit(3))", "--"],
  });
  input.write(line({ jsonrpc: "2.0", id: 1, method: "tools/call" }) + "\n");

  expect(await exited).toBe(3);
  // The Agent sees the server close instead of waiting on it.
  expect(output.writableEnded).toBe(true);
  // Later requests go nowhere, without failing the proxy.
  input.write(line({ jsonrpc: "2.0", id: 2, method: "tools/call" }) + "\n");
});
