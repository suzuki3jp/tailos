import { loginOrigin } from "@/presentation/http/middlewares/login-origin.ts";
import { returnToParam, signInPath } from "@tailos/core/auth";
import { Hono } from "hono";
import type { Bindings } from "@/bindings.ts";
import type { LoginAuth } from "@/application/auth/login.ts";

export function createLoginRoutes(
  createLoginAuth: (env: Bindings) => LoginAuth | null,
) {
  function redirectAfterAuth(response: Response, location: string) {
    const headers = new Headers(response.headers);
    headers.delete("Content-Type");
    headers.set("Location", location);
    return new Response(null, { headers, status: 303 });
  }

  return new Hono<{ Bindings: Bindings }>()
    .post("/login", loginOrigin, async (c) => {
      const auth = createLoginAuth(c.env);
      if (!auth) return c.notFound();
      // The sign-in page validates the path and leaves for it once signed in.
      const signIn = new URL(signInPath, c.env.TAILOS_WEB_ORIGIN);
      const returnTo = c.req.query(returnToParam);
      if (returnTo) signIn.searchParams.set(returnToParam, returnTo);
      const response = await auth.api.signInSocial({
        body: {
          provider: "github",
          callbackURL: signIn.href,
          errorCallbackURL: signIn.href,
        },
        headers: c.req.raw.headers,
        asResponse: true,
      });
      const location = response.headers.get("Location");
      return response.ok && location
        ? redirectAfterAuth(response, location)
        : response;
    })
    .get("/callback/github", loginOrigin, (c) => {
      const auth = createLoginAuth(c.env);
      return auth ? auth.handler(c.req.raw) : c.notFound();
    })
    .post("/logout", loginOrigin, async (c) => {
      const auth = createLoginAuth(c.env);
      if (!auth) return c.notFound();
      const response = await auth.api.signOut({
        headers: c.req.raw.headers,
        asResponse: true,
      });
      return response.ok
        ? redirectAfterAuth(
            response,
            new URL(signInPath, c.env.TAILOS_WEB_ORIGIN).href,
          )
        : response;
    });
}
