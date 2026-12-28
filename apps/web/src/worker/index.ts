import { loginSessionCookieName, webBrowserApiPath } from "@tailos/core/auth";
import handler from "vinext/server/fetch-handler";
import {
  apiOrigin,
  isPreview,
  requestPathHeader,
  usesWebApiProxy,
} from "@/shared/config";
import {
  fetchBrowserApi,
  type BrowserApiBindings,
} from "@/shared/config/index.server";
import { hasAccess, type AccessBindings } from "./access";

const legacyCookieName = `__Secure-${loginSessionCookieName}`;

export default {
  async fetch(request: Request, env, ctx) {
    const url = new URL(request.url);
    const { origin, pathname, hostname } = url;
    const isApiRequest =
      usesWebApiProxy &&
      (pathname === webBrowserApiPath ||
        pathname.startsWith(`${webBrowserApiPath}/`));
    if ((isPreview || isApiRequest) && origin !== apiOrigin)
      return new Response(null, { status: 404 });
    const isPublicHealth =
      !isPreview &&
      origin === apiOrigin &&
      pathname === "/health" &&
      (request.method === "GET" || request.method === "HEAD");
    if (
      !import.meta.env.DEV &&
      usesWebApiProxy &&
      !isPublicHealth &&
      !(await hasAccess(request, env))
    )
      return new Response(null, {
        status: 403,
        headers: { "Cache-Control": "private, no-store" },
      });
    if (isApiRequest) {
      const upstream = new Request(request);
      for (const name of request.headers.keys()) {
        if (name.startsWith("cf-access-")) upstream.headers.delete(name);
      }
      const cookies = request.headers.get("Cookie");
      if (cookies) {
        const tailosCookies = cookies
          .split(";")
          .filter((cookie) => !cookie.trimStart().startsWith("CF_"));
        if (tailosCookies.length)
          upstream.headers.set("Cookie", tailosCookies.join(";"));
        else upstream.headers.delete("Cookie");
      }
      return fetchBrowserApi(env, upstream);
    }

    const nonce = btoa(
      String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
    );
    const nonceSource = `'nonce-${nonce}'`;
    const scriptSource = import.meta.env.DEV
      ? "'unsafe-inline' 'unsafe-eval'"
      : nonceSource;
    const styleSource = import.meta.env.DEV ? "'unsafe-inline'" : nonceSource;
    const csp = [
      "default-src 'none'",
      `script-src 'self' ${scriptSource}`,
      `style-src 'self' ${styleSource}`,
      "style-src-attr 'unsafe-inline'",
      // The API's origin: images attached to replies, when it is not 'self'.
      `img-src 'self' ${apiOrigin} https://avatars.githubusercontent.com`,
      "font-src 'self'",
      `connect-src 'self' ${apiOrigin} ${apiOrigin.replace(/^http/, "ws")}${import.meta.env.DEV ? " ws: wss:" : ""}`,
      `form-action 'self' ${apiOrigin} https://github.com`,
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join("; ");

    // vinext reads the request CSP to tag its streamed inline scripts.
    const securedRequest = new Request(request);
    securedRequest.headers.set("Content-Security-Policy", csp);
    // Client navigations add vinext's cache-busting parameter to the page's own.
    url.searchParams.delete("_rsc");
    securedRequest.headers.set(requestPathHeader, pathname + url.search);
    const response: Response = await handler.fetch(securedRequest, env, ctx);
    if (!response.headers.get("Content-Type")?.startsWith("text/html")) {
      return response;
    }

    const securedResponse = new Response(response.body, response);
    securedResponse.headers.set("Content-Security-Policy", csp);
    securedResponse.headers.set("Cache-Control", "private, no-store");
    // Cross-origin login forms must retain the Origin header for the API check.
    securedResponse.headers.set("Referrer-Policy", "strict-origin");
    securedResponse.headers.set("X-Frame-Options", "DENY");
    securedResponse.headers.set("X-Content-Type-Options", "nosniff");
    if (
      !isPreview &&
      usesWebApiProxy &&
      origin === apiOrigin &&
      request.headers
        .get("Cookie")
        ?.split(";")
        .some((cookie) => cookie.trimStart().startsWith(`${legacyCookieName}=`))
    ) {
      securedResponse.headers.append(
        "Set-Cookie",
        `${legacyCookieName}=; Max-Age=0; Path=/; Domain=${hostname}; HttpOnly; Secure; SameSite=Lax`,
      );
    }
    return securedResponse;
  },
} satisfies ExportedHandler<
  { ASSETS: Fetcher } & BrowserApiBindings & AccessBindings
>;
