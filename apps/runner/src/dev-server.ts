import {
  request as httpRequest,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from "node:http";
import { connect } from "node:net";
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
    (reply) => {
      const headers = { ...reply.headers };
      for (const name of ["location", "access-control-allow-origin"]) {
        const value = headers[name];
        if (typeof value === "string") headers[name] = browserAddress(value);
      }
      response.writeHead(reply.statusCode ?? 502, headers);
      reply.pipe(response);
    },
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

/** Connects a browser WebSocket, such as hot reloading, to the dev server. */
export function upgradeDevServer(
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  { port, path }: DevServerTarget,
) {
  const upstream = connect({ host: "localhost", port }, () => {
    const lines = [`${request.method} ${path} HTTP/1.1`];
    for (const [name, value] of Object.entries(localHeaders(request, port)))
      for (const item of [value].flat())
        if (item !== undefined) lines.push(`${name}: ${item}`);
    upstream.write(lines.join("\r\n") + "\r\n\r\n");
    if (head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
}
