import { once } from "node:events";
import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type Server,
} from "node:http";
import { connect, type AddressInfo } from "node:net";
import { expect, test, type TestContext } from "vitest";
import {
  devServerTarget,
  forwardDevServer,
  upgradeDevServer,
} from "@/dev-server.ts";

async function listen(t: TestContext, server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.onTestFinished(
    () => new Promise<void>((done) => server.close(() => done())),
  );
  return (server.address() as AddressInfo).port;
}

/** A dev server that records what it was sent and answers with redirects. */
async function devServer(t: TestContext) {
  const seen: IncomingHttpHeaders[] = [];
  const server = createServer((incoming, response) => {
    seen.push(incoming.headers);
    response
      .writeHead(302, {
        Location: "http://localhost:5173/login",
        "Access-Control-Allow-Origin": "http://localhost:3000",
        "X-Other": "http://localhost:5173/",
      })
      .end();
  });
  server.on("upgrade", (incoming, socket) => {
    seen.push(incoming.headers);
    socket.end(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nhmr",
    );
  });
  return { port: await listen(t, server), seen };
}

/** A Runner that forwards everything to the dev server port it is given. */
async function forwarder(t: TestContext, port: number) {
  const server = createServer((incoming, response) =>
    forwardDevServer(incoming, response, { port, path: incoming.url! }),
  );
  server.on("upgrade", (incoming, socket, head) =>
    upgradeDevServer(incoming, socket, head, { port, path: incoming.url! }),
  );
  return listen(t, server);
}

const browserHeaders = {
  Host: "5173.dev.tailos.internal",
  Origin: "http://3000.dev.tailos.internal",
  Referer: "http://3000.dev.tailos.internal/page",
  Authorization: "Basic app",
  "X-Tailos-Runner": `Bearer ${"k".repeat(64)}`,
};

const upgradeRequest = (path: string) =>
  [
    `GET ${path} HTTP/1.1`,
    ...Object.entries(browserHeaders).map(
      ([name, value]) => `${name}: ${value}`,
    ),
    "Upgrade: websocket",
    "Connection: Upgrade",
    "",
    "",
  ].join("\r\n");

/**
 * Sends raw bytes on one connection, and more once it is answered, and reads
 * until the other side ends it.
 */
const exchange = (port: number, sent: string, next?: string) =>
  new Promise<string>((resolve, reject) => {
    const socket = connect(port, "127.0.0.1", () => socket.write(sent));
    let data = "";
    socket.on("data", (chunk) => {
      if (!data && next) socket.write(next);
      data += chunk;
    });
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
  });

test("reads only the fixed dev server ports", () => {
  expect(devServerTarget("/dev-server/5173/src/main.ts?v=1")).toEqual({
    port: 5173,
    path: "/src/main.ts?v=1",
  });
  expect(devServerTarget("/dev-server/3000")).toEqual({
    port: 3000,
    path: "/",
  });
  for (const url of [
    "/dev-server/8080/",
    "/dev-server/9000/",
    "/dev-server/5173x/",
    "/job",
    undefined,
  ])
    expect(devServerTarget(url)).toBeUndefined();
});

test("shows the dev server its own localhost, and the browser its hostnames", async (t) => {
  const { port, seen } = await devServer(t);
  const forwarding = await forwarder(t, port);

  const reply = await new Promise<{
    status?: number;
    headers: IncomingHttpHeaders;
  }>((resolve, reject) =>
    request(
      {
        host: "127.0.0.1",
        port: forwarding,
        path: "/",
        headers: browserHeaders,
      },
      (response) => {
        response.resume();
        resolve({ status: response.statusCode, headers: response.headers });
      },
    )
      .on("error", reject)
      .end(),
  );

  expect(seen[0]).toMatchObject({
    host: `localhost:${port}`,
    origin: "http://localhost:3000",
    referer: "http://localhost:3000/page",
    // The page's own credentials go on.
    authorization: "Basic app",
  });
  // The Runner's key does not.
  expect(seen[0]).not.toHaveProperty("x-tailos-runner");
  expect(reply.status).toBe(302);
  expect(reply.headers).toMatchObject({
    location: "http://5173.dev.tailos.internal/login",
    "access-control-allow-origin": "http://3000.dev.tailos.internal",
    // Other headers stay as the dev server sent them.
    "x-other": "http://localhost:5173/",
  });
});

test("ends the dev server request when the browser leaves", async (t) => {
  let closed: () => void;
  const upstreamClosed = new Promise<void>((resolve) => (closed = resolve));
  // An endless event stream, as some dev servers keep for reloading.
  const server = createServer((incoming, response) => {
    incoming.on("close", () => closed());
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.write("data: ready\n\n");
  });
  const port = await listen(t, server);
  const forwarding = await forwarder(t, port);

  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${forwarding}/events`, {
    signal: controller.signal,
  });
  expect(response.status).toBe(200);
  controller.abort();
  await upstreamClosed;
});

test("answers 502 when nothing listens on the port", async (t) => {
  const closed = createServer();
  const port = await listen(t, closed);
  await new Promise<void>((done) => closed.close(() => done()));
  const forwarding = await forwarder(t, port);

  const response = await fetch(`http://127.0.0.1:${forwarding}/`);
  expect(response.status).toBe(502);
  expect(await response.text()).toContain(String(port));
});

test("connects a WebSocket upgrade to the dev server", async (t) => {
  const { port, seen } = await devServer(t);
  const forwarding = await forwarder(t, port);

  const received = await exchange(forwarding, upgradeRequest("/hmr"));

  expect(received).toMatch(/^HTTP\/1\.1 101 /);
  expect(received.endsWith("hmr")).toBe(true);
  expect(seen[0]).toMatchObject({
    host: `localhost:${port}`,
    origin: "http://localhost:3000",
  });
  expect(seen[0]).not.toHaveProperty("x-tailos-runner");
});

test("ends the connection of an upgrade that the dev server refuses", async (t) => {
  const seen: (string | undefined)[] = [];
  const port = await listen(
    t,
    createServer((incoming, response) => {
      seen.push(incoming.url);
      response
        .writeHead(403, {
          "Access-Control-Allow-Origin": "http://localhost:3000",
        })
        .end("forbidden");
    }),
  );
  const forwarding = await forwarder(t, port);

  // The controller reuses a connection that answered: its next request is for
  // the Runner, such as the Run's status with the control key.
  const received = await exchange(
    forwarding,
    upgradeRequest("/stream"),
    "GET /job/1 HTTP/1.1\r\nHost: runner\r\nAuthorization: Bearer key\r\n\r\n",
  );

  expect(seen).toEqual(["/stream"]);
  expect(received.match(/^HTTP\/1\.1 /gm)).toHaveLength(1);
  expect(received).toMatch(/^HTTP\/1\.1 403 /);
  expect(received).toMatch(/^connection: close\r$/im);
  expect(received).toMatch(
    /^access-control-allow-origin: http:\/\/3000\.dev\.tailos\.internal\r$/im,
  );
  expect(received).toContain("forbidden");
});

test("keeps running when the dev server answers with a status Node cannot send", async (t) => {
  const port = await listen(
    t,
    createServer((incoming, response) => {
      if (incoming.url === "/ok") response.end("ok");
      else incoming.socket.end("HTTP/1.1 099 Low\r\nContent-Length: 0\r\n\r\n");
    }),
  );
  const forwarding = await forwarder(t, port);

  await expect(fetch(`http://127.0.0.1:${forwarding}/bad`)).rejects.toThrow();
  expect(await exchange(forwarding, upgradeRequest("/bad"))).toBe("");
  const next = await fetch(`http://127.0.0.1:${forwarding}/ok`);
  expect(await next.text()).toBe("ok");
});

test.for([
  ["before the dev server answers", false],
  ["during a refusal that does not end", true],
] as const)(
  "ends the dev server request when the WebSocket client leaves %s",
  async ([, refuse], t) => {
    let arrived: () => void;
    const requested = new Promise<void>((resolve) => (arrived = resolve));
    let closed: () => void;
    const upstreamClosed = new Promise<void>((resolve) => (closed = resolve));
    const port = await listen(
      t,
      createServer((incoming, response) => {
        incoming.socket.on("close", () => closed());
        if (refuse) response.writeHead(403).write("no");
        arrived();
      }),
    );
    const forwarding = await forwarder(t, port);

    const socket = connect(forwarding, "127.0.0.1", () =>
      socket.write(upgradeRequest("/stream")),
    );
    await requested;
    if (refuse) await once(socket, "data");
    socket.destroy();
    await upstreamClosed;
  },
);
