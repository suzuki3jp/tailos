import {
  request as httpRequest,
  ServerResponse,
  type IncomingMessage,
  type OutgoingHttpHeaders,
} from "node:http";
import type { Socket } from "node:net";
import type { Duplex } from "node:stream";
import {
  devServerHost,
  devServerKeyHeader,
  devServerPorts,
} from "@tailos/core/browser";

/** A dev server request from the browser, which the API sends here. */
export type DevServerTarget = { port: number; path: string };

/** Reads `/dev-server/<port><path>`, for a port the browser can open. */
export function devServerTarget(
  url: string | undefined,
): DevServerTarget | undefined {
  const match = /^\/dev-server\/(\d{1,5})(\/.*)?$/.exec(url ?? "");
  const port = Number(match?.[1]);
  return match && (devServerPorts as readonly number[]).includes(port)
    ? { port, path: match[2] ?? "/" }
    : undefined;
}

const ports = devServerPorts.join("|");
const browserOrigin = new RegExp(
  `^http://(${ports})\\.dev\\.tailos\\.internal(?=/|$)`,
  "i",
);
const localOrigin = new RegExp(
  `^http://(?:localhost|127\\.0\\.0\\.1):(${ports})(?=/|$)`,
  "i",
);

/**
 * The dev server sees the request as one from its own localhost, so that its
 * host checks pass as they do for a person working on the machine.
 */
function localHeaders(request: IncomingMessage, port: number) {
  const headers: OutgoingHttpHeaders = { ...request.headers };
  // The controller's key stays with the Runner.
  delete headers[devServerKeyHeader];
  headers.host = `localhost:${port}`;
  for (const name of ["origin", "referer"]) {
    const value = headers[name];
    if (typeof value === "string")
      headers[name] = value.replace(
        browserOrigin,
        (_, named: string) => `http://localhost:${named}`,
      );
  }
  return headers;
}

/** Addresses the dev server gives for itself, as the browser reaches them. */
const browserAddress = (value: string) =>
  value.replace(
    localOrigin,
    (_, named: string) => `http://${devServerHost(Number(named))}`,
  );

/** Passes the dev server's answer on, with the addresses the browser uses. */
function answer(reply: IncomingMessage, response: ServerResponse) {
  const headers = { ...reply.headers };
  for (const name of ["location", "access-control-allow-origin"]) {
    const value = headers[name];
    if (typeof value === "string") headers[name] = browserAddress(value);
  }
  try {
    response.writeHead(reply.statusCode ?? 502, headers);
  } catch {
    // Node reads some answers that it refuses to send, such as a status below
    // 100: they end this exchange, not the Runner.
    reply.destroy();
    response.destroy();
    return;
  }
  reply.pipe(response);
}

/** Forwards a browser request to the dev server on the port it names. */
export function forwardDevServer(
  request: IncomingMessage,
  response: ServerResponse,
  { port, path }: DevServerTarget,
) {
  const upstream = httpRequest(
    {
      // Dev servers listen on 127.0.0.1 or ::1 depending on the tool.
      host: "localhost",
      port,
      method: request.method,
      path,
      headers: localHeaders(request, port),
    },
    (reply) => answer(reply, response),
  );
  // A browser that leaves, as from an endless event stream, ends the request.
  response.on("close", () => {
    if (!response.writableFinished) upstream.destroy();
  });
  upstream.on("error", () => {
    if (response.headersSent) response.destroy();
    else
      response
        .writeHead(502, { "Content-Type": "text/plain; charset=utf-8" })
        .end(`No dev server answered on port ${port}.`);
  });
  request.pipe(upstream);
}

/**
 * Connects a browser WebSocket, such as hot reloading, to the dev server. The
 * connections are joined only once the dev server accepts the upgrade: after a
 * refusal the controller would reuse its connection for the Runner's own
 * requests, and they would reach the dev server with the control key.
 */
export function upgradeDevServer(
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  { port, path }: DevServerTarget,
) {
  const upstream = httpRequest({
    host: "localhost",
    port,
    method: request.method,
    path,
    headers: localHeaders(request, port),
    agent: false,
  });
  // A client that leaves before it is answered, or during an endless refusal,
  // ends the request. Its leaving only shows while its connection is read.
  const leave = () => upstream.destroy();
  socket.on("end", leave);
  socket.on("close", leave);
  socket.read(0);
  upstream.on("upgrade", (reply, peer, first) => {
    socket.off("end", leave);
    socket.off("close", leave);
    const lines = [`HTTP/1.1 ${reply.statusCode} ${reply.statusMessage}`];
    for (let i = 0; i < reply.rawHeaders.length; i += 2)
      lines.push(`${reply.rawHeaders[i]}: ${reply.rawHeaders[i + 1]}`);
    socket.write(lines.join("\r\n") + "\r\n\r\n");
    if (first.length) socket.write(first);
    if (head.length) peer.write(head);
    peer.on("error", () => socket.destroy());
    socket.on("error", () => peer.destroy());
    peer.pipe(socket);
    socket.pipe(peer);
  });
  upstream.on("response", (reply) => {
    const response = new ServerResponse(request);
    // http.Server, the only caller, upgrades a net.Socket: the type says
    // Duplex only for servers that are fed other streams.
    response.assignSocket(socket as Socket);
    response.on("finish", () => socket.end());
    // Nothing more on this connection is for anyone.
    socket.resume();
    // A dev server that stops halfway must not leave the browser waiting.
    reply.on("close", () => {
      if (!reply.complete) socket.destroy();
    });
    reply.headers.connection = "close";
    delete reply.headers["keep-alive"];
    answer(reply, response);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
  upstream.end();
}
