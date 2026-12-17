import { WorkerEntrypoint } from "cloudflare:workers";
import {
  browserCdpUrl,
  browserHost,
  devServerDomain,
  devServerPort,
  devServerPorts,
} from "@tailos/core/browser";
import type { Bindings } from "@/bindings.ts";

/** The Session whose Runner holds the Turn's browser and dev servers. */
export type BrowserRunProps = { sessionId: string };

/** How long an unused browser stays open; the Turn's end closes it sooner. */
export const browserKeepAliveMs = 20 * 60_000;

const refused = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

// WebSocket close codes that may be sent on; the others only describe why a
// connection ended.
const closeCode = (code: number) =>
  code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000;

/**
 * Passes a WebSocket on to the client. The one a fetch returns cannot be
 * returned as it is: its upgrade response lacks the headers a client expects.
 */
export function relayWebSocket(upstream: WebSocket): Response {
  const [client, server] = Object.values(new WebSocketPair()) as [
    WebSocket,
    WebSocket,
  ];
  upstream.accept();
  server.accept();
  const pipe = (from: WebSocket, to: WebSocket) => {
    from.addEventListener("message", (event) => {
      try {
        to.send(event.data);
      } catch {
        from.close(1011);
      }
    });
    from.addEventListener("close", (event) => {
      try {
        to.close(closeCode(event.code), event.reason);
      } catch {
        // Already closed.
      }
    });
    from.addEventListener("error", () => {
      try {
        to.close(1011);
      } catch {
        // Already closed.
      }
    });
  };
  pipe(server, upstream);
  pipe(upstream, server);
  return new Response(null, { status: 101, webSocket: client });
}

/**
 * Receives the container's CDP connections to the browser host, and joins
 * them to the Turn's Browser Run session. No Cloudflare token is in the
 * container: the Session's Runner acquires the browser.
 */
export async function connectBrowser(
  request: Request,
  env: Pick<Bindings, "BROWSER" | "RUNNER">,
  sessionId: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.hostname !== browserHost)
    return refused(404, "Tailos serves only the browser here.");
  // Clients that discover the browser over HTTP, as Playwright does for an
  // http:// endpoint, read where to connect from here.
  if (url.pathname === "/json/version" || url.pathname === "/json/version/")
    return Response.json({
      Browser: "Cloudflare Browser Run",
      webSocketDebuggerUrl: browserCdpUrl,
    });
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return refused(426, "Connect to the browser with a WebSocket.");
  const browser = env.BROWSER;
  const session = await env.RUNNER?.getByName(sessionId)
    .browserSession()
    .catch(() => null);
  if (!browser || !session)
    return refused(503, "The browser is not available for this Turn.");
  const connection = await browser.connectSession(session);
  const upstream = await connection.webSocket.fetch(
    "https://browser-binding.invalid",
    { headers: { Upgrade: "websocket" } },
  );
  if (!upstream.webSocket)
    return refused(502, "The browser did not accept the connection.");
  return relayWebSocket(upstream.webSocket);
}

/** Receives the container's intercepted connections to the browser. */
export class BrowserRunEgress extends WorkerEntrypoint<
  Bindings,
  BrowserRunProps
> {
  override fetch(request: Request) {
    return connectBrowser(request, this.env, this.ctx.props.sessionId);
  }
}

/**
 * Receives requests for `<port>.dev.tailos.internal`, from the browser and
 * from the container's own commands, for the Session's dev servers.
 */
export class DevServerIngress extends WorkerEntrypoint<
  Bindings,
  BrowserRunProps
> {
  override async fetch(request: Request) {
    if (devServerPort(new URL(request.url).hostname) === undefined)
      return refused(
        404,
        `Dev servers are reachable at http://<port>.${devServerDomain} on ports ${devServerPorts.join(", ")}.`,
      );
    const runner = this.env.RUNNER?.getByName(this.ctx.props.sessionId);
    if (!runner) return refused(503, "The dev server is not reachable now.");
    return runner.fetch(request);
  }
}
