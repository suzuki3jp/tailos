import { expect, test, vi } from "vitest";
import {
  browserKeepAliveMs,
  connectBrowser,
  DevServerIngress,
} from "@/infrastructure/cloudflare/browser-run.ts";
import { RunnerContainer } from "@/infrastructure/cloudflare/runner-container.ts";
import type { Bindings, BrowserBinding } from "@/bindings.ts";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown,
    ) {}
  },
  WorkerEntrypoint: class {},
}));

function memoryStorage(values: Map<string, unknown>) {
  return {
    async get(key: string) {
      return values.get(key);
    },
    async put(key: string, value: unknown) {
      values.set(key, value);
    },
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) values.delete(key);
      return true;
    },
  };
}

function browserBinding(endTime?: number) {
  let next = 0;
  const binding = {
    acquire: vi.fn(async (_options: unknown) => ({
      sessionId: `browser-${++next}`,
    })),
    connectSession: vi.fn(),
    getSession: vi.fn(async (sessionId: string) => ({ sessionId, endTime })),
    closeSession: vi.fn(async () => ({})),
  };
  return binding as typeof binding & BrowserBinding;
}

function runner(
  values: Map<string, unknown>,
  browser: BrowserBinding,
  container?: unknown,
) {
  const ingress = vi.fn((options: unknown) => ({ ingress: options }));
  const created = new RunnerContainer(
    {
      storage: memoryStorage(values),
      container,
      exports: { DevServerIngress: ingress },
    } as unknown as ConstructorParameters<typeof RunnerContainer>[0],
    { BROWSER: browser } as unknown as ConstructorParameters<
      typeof RunnerContainer
    >[1],
  );
  return { runner: created, ingress };
}

const turn = () =>
  new Map<string, unknown>([
    ["sessionId", "session-1"],
    ["runId", "run-1"],
  ]);

test("tells HTTP clients where the browser is and asks the rest for a WebSocket", async () => {
  const env = {} as Pick<Bindings, "BROWSER" | "RUNNER">;
  const version = await connectBrowser(
    new Request("http://browser.tailos.internal/json/version/"),
    env,
    "session-1",
  );
  expect(await version.json()).toMatchObject({
    webSocketDebuggerUrl: "ws://browser.tailos.internal/",
  });
  expect(
    (
      await connectBrowser(
        new Request("http://browser.tailos.internal/"),
        env,
        "session-1",
      )
    ).status,
  ).toBe(426);
  expect(
    (
      await connectBrowser(
        new Request("http://example.com/json/version"),
        env,
        "session-1",
      )
    ).status,
  ).toBe(404);
});

test("refuses a browser connection when the Turn has no browser", async () => {
  const browser = browserBinding();
  for (const browserSession of [
    async () => null,
    async () => {
      throw new Error("Runner unavailable");
    },
  ]) {
    const response = await connectBrowser(
      new Request("http://browser.tailos.internal/", {
        headers: { Upgrade: "websocket" },
      }),
      {
        BROWSER: browser,
        RUNNER: { getByName: () => ({ browserSession }) },
      } as unknown as Pick<Bindings, "BROWSER" | "RUNNER">,
      "session-1",
    );
    expect(response.status).toBe(503);
  }
  expect(browser.connectSession).not.toHaveBeenCalled();
});

test("sends only the fixed dev server hosts to the Session's Runner", async () => {
  const fetch = vi.fn(async () => new Response("page"));
  const getByName = vi.fn(() => ({ fetch }));
  const ingress = Object.assign(
    Object.create(DevServerIngress.prototype) as DevServerIngress,
    {
      env: { RUNNER: { getByName } },
      ctx: { props: { sessionId: "session-1" } },
    },
  );

  const other = await ingress.fetch(
    new Request("http://9000.dev.tailos.internal/"),
  );
  expect(other.status).toBe(404);
  expect(await other.text()).toContain("5173");
  expect(fetch).not.toHaveBeenCalled();

  const request = new Request("http://5173.dev.tailos.internal/app.js");
  expect(await (await ingress.fetch(request)).text()).toBe("page");
  expect(getByName).toHaveBeenCalledWith("session-1");
  expect(fetch).toHaveBeenCalledWith(request);
});

test("acquires one browser for the Turn, routing the dev server hosts to the Session", async () => {
  const values = turn();
  const browser = browserBinding();
  const { runner: container, ingress } = runner(values, browser);

  // Connections that arrive together share the browser.
  const sessions = await Promise.all([
    container.browserSession(),
    container.browserSession(),
  ]);
  expect(sessions).toEqual(["browser-1", "browser-1"]);
  expect(await container.browserSession()).toBe("browser-1");
  expect(browser.acquire).toHaveBeenCalledOnce();
  const options = browser.acquire.mock.calls[0]![0] as {
    keepAlive: number;
    outboundByHost: Record<string, unknown>;
  };
  expect(options.keepAlive).toBe(browserKeepAliveMs);
  expect(Object.keys(options.outboundByHost)).toEqual([
    "3000.dev.tailos.internal",
    "3001.dev.tailos.internal",
    "4173.dev.tailos.internal",
    "4200.dev.tailos.internal",
    "4321.dev.tailos.internal",
    "5173.dev.tailos.internal",
    "8000.dev.tailos.internal",
    "8787.dev.tailos.internal",
  ]);
  expect(ingress).toHaveBeenCalledWith({ props: { sessionId: "session-1" } });
});

test("acquires a new browser once the previous one closed", async () => {
  const values = turn();
  values.set("browserSession", "browser-0");
  const browser = browserBinding(Date.now());
  const { runner: container } = runner(values, browser);

  expect(await container.browserSession()).toBe("browser-1");
  expect(values.get("browserSession")).toBe("browser-1");
});

test("keeps the browser it cannot look up rather than acquiring another", async () => {
  const values = turn();
  values.set("browserSession", "browser-0");
  const browser = browserBinding();
  browser.getSession.mockRejectedValueOnce(new Error("unavailable"));
  const { runner: container } = runner(values, browser);

  await expect(container.browserSession()).rejects.toThrow("unavailable");
  expect(browser.acquire).not.toHaveBeenCalled();
  expect(values.get("browserSession")).toBe("browser-0");
  // The next connection uses it again once it can be looked up.
  expect(await container.browserSession()).toBe("browser-0");
});

test("gives no browser after the Turn, and closes one acquired as it ended", async () => {
  const browser = browserBinding();
  const ended = turn();
  ended.set("agentEgressClosed", true);
  expect(await runner(ended, browser).runner.browserSession()).toBeNull();
  const idle = new Map<string, unknown>([["sessionId", "session-1"]]);
  expect(await runner(idle, browser).runner.browserSession()).toBeNull();
  expect(browser.acquire).not.toHaveBeenCalled();

  const values = turn();
  browser.acquire.mockImplementationOnce(async () => {
    values.set("agentEgressClosed", true);
    return { sessionId: "late" };
  });
  expect(await runner(values, browser).runner.browserSession()).toBeNull();
  expect(browser.closeSession).toHaveBeenCalledWith("late");
  expect(values.has("browserSession")).toBe(false);
});

test("closes the Turn's browser even if Browser Run fails to", async () => {
  const values = turn();
  values.set("browserSession", "browser-1");
  const browser = browserBinding();
  browser.closeSession.mockRejectedValueOnce(new Error("unavailable"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { runner: container } = runner(values, browser);

  await (
    container as unknown as { closeBrowser(): Promise<void> }
  ).closeBrowser();
  expect(browser.closeSession).toHaveBeenCalledWith("browser-1");
  expect(values.has("browserSession")).toBe(false);
});

test("forwards a dev server request to the Runner with its key", async () => {
  const values = turn();
  values.set("runnerKey", "k".repeat(64));
  const fetch = vi.fn(
    async (_url: string, _init: RequestInit) => new Response("page"),
  );
  const { runner: container } = runner(values, browserBinding(), {
    running: true,
    getTcpPort: () => ({ fetch }),
  });

  const response = await container.fetch(
    new Request("http://5173.dev.tailos.internal/src/main.ts?v=1", {
      headers: { "X-Tailos-Runner": "forged", Authorization: "Basic app" },
    }),
  );
  expect(await response.text()).toBe("page");
  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("http://runner/dev-server/5173/src/main.ts?v=1");
  const headers = new Headers(init.headers);
  expect(headers.get("X-Tailos-Runner")).toBe(`Bearer ${"k".repeat(64)}`);
  // The page's own credentials go on to the dev server.
  expect(headers.get("Authorization")).toBe("Basic app");
  expect(init.redirect).toBe("manual");

  expect(
    (await container.fetch(new Request("http://9000.dev.tailos.internal/")))
      .status,
  ).toBe(503);
});
