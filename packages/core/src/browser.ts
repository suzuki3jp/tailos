/**
 * Where the Agent's commands reach the Browser Run browser over CDP. The API
 * intercepts it in the container, so no Cloudflare token is needed there.
 */
export const browserHost = "browser.tailos.internal";

/**
 * The CDP endpoint the Agent's tools connect to, given to its commands as
 * `TAILOS_BROWSER_CDP_URL`.
 */
export const browserCdpUrl = `ws://${browserHost}/`;

/** Under this domain the browser opens the container's dev servers. */
export const devServerDomain = "dev.tailos.internal";

/**
 * The ports the browser can open: Browser Run routes at most eight exact
 * hostnames, fixed when its session starts, and neither opens localhost nor
 * routes a URL with a port.
 */
export const devServerPorts = [
  3000, 3001, 4173, 4200, 4321, 5173, 8000, 8787,
] as const;

/** The hostname that opens the dev server on a port, as `5173.dev.tailos.internal`. */
export const devServerHost = (port: number) => `${port}.${devServerDomain}`;

/**
 * Carries the Runner's control key on a dev server request, leaving the
 * Authorization header to the browser.
 */
export const devServerKeyHeader = "x-tailos-runner";

/** The port a dev server hostname names, if it is one the browser can open. */
export function devServerPort(hostname: string): number | undefined {
  const match = /^(\d{1,5})\.dev\.tailos\.internal$/.exec(
    hostname.toLowerCase(),
  );
  const port = Number(match?.[1]);
  return (devServerPorts as readonly number[]).includes(port)
    ? port
    : undefined;
}
