import { assert, expect, test, type TestContext, vi } from "vitest";
import { createTestDb } from "@/infrastructure/d1/testing.ts";
import app, { browserProxy } from "@/bootstrap/http.ts";
import {
  createTestOperator,
  testLoginBindings,
} from "@/infrastructure/auth/testing.ts";
import {
  createLoginAuth,
  findOnlyGithubUser,
} from "@/infrastructure/auth/login.ts";

test.for([false, true])(
  "GitHub login persists only the Tailos session (Web proxy: %s)",
  exerciseGitHubLogin,
);

async function exerciseGitHubLogin(viaWeb: boolean, t: TestContext) {
  const DB = await createTestDb(t);
  const bindings = testLoginBindings(DB);
  const webOrigin = bindings.TAILOS_WEB_ORIGIN;
  const origin = viaWeb ? webOrigin : bindings.TAILOS_PUBLIC_ORIGIN;
  const base = viaWeb ? "/api/v1" : "/v1";
  const router = viaWeb ? browserProxy : app;
  const env = {
    ...bindings,
    TAILOS_BROWSER_API_VIA_WEB: viaWeb ? "true" : undefined,
  };
  const callback = `${origin}${base}/auth/callback/github`;
  const fetch = globalThis.fetch;
  let exchanges = 0;
  const mock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === "https://github.com/login/oauth/access_token") {
        exchanges++;
        const body = new URLSearchParams(String(init?.body));
        assert(body.get("code_verifier"));
        return Response.json({
          access_token: "github-token",
          token_type: "bearer",
          scope: "read:user,user:email",
        });
      }
      if (url === "https://api.github.com/user") {
        return Response.json({
          id: 999,
          login: "operator",
          name: "Operator",
          email: null,
        });
      }
      if (url === "https://api.github.com/user/emails") {
        return Response.json([
          { email: "operator@example.test", primary: true, verified: true },
        ]);
      }
      return fetch(input, init);
    });
  t.onTestFinished(() => {
    mock.mockRestore();
  });

  const cookieHeader = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((line) => line.split(";", 1)[0])
      .join("; ");
  const request = (path: string, init?: RequestInit) =>
    router.request(origin + base + path, init, env);
  const start = async (query = "") => {
    const response = await request(`/auth/login${query}`, {
      method: "POST",
      headers: { Origin: webOrigin },
    });
    expect(response.status, await response.clone().text()).toBe(303);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const url = new URL(response.headers.get("Location") ?? "");
    expect(url.origin).toBe("https://github.com");
    expect(url.searchParams.get("redirect_uri")).toBe(callback);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const state = url.searchParams.get("state");
    assert(state);
    const cookie = cookieHeader(response);
    assert(cookie);
    expect(
      response.headers
        .getSetCookie()
        .every((line) => !line.includes("Domain=")),
    ).toBe(true);
    if (viaWeb) {
      for (const line of response.headers.getSetCookie()) {
        expect(line).toMatch(/^__Host-tailos\./);
        expect(line).toContain("Secure");
        expect(line).toContain("Path=/");
      }
    }
    return { state, cookie };
  };
  const finish = ({ state, cookie }: Awaited<ReturnType<typeof start>>) =>
    router.request(
      callback + "?" + new URLSearchParams({ state, code: "test-code" }),
      { headers: { Cookie: cookie } },
      env,
    );

  expect((await app.request(origin + "/login")).status).toBe(404);
  expect(
    (
      await request("/auth/login", {
        method: "POST",
        headers: { Origin: "null" },
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await request("/auth/login", {
        method: "POST",
        headers: { Origin: "https://other.example" },
      })
    ).status,
  ).toBe(403);
  const wrongState = await start();
  await finish({ ...wrongState, state: "wrong" });
  expect(exchanges).toBe(0);

  const login = await start();
  const granted = await finish(login);
  expect(granted.headers.get("Location")).toBe(webOrigin + "/sign-in");
  expect(granted.headers.get("Cache-Control")).toBe("private, no-store");
  const sessionCookie = cookieHeader(granted);
  const account = await request("/account", {
    headers: { Cookie: sessionCookie, Origin: webOrigin },
  });
  expect(account.status).toBe(200);
  expect(await account.json()).toStrictEqual({ connectEnabled: false });
  expect(account.headers.get("Access-Control-Allow-Origin")).toBe(webOrigin);
  expect(account.headers.get("Access-Control-Allow-Credentials")).toBe("true");
  assert(
    granted.headers
      .getSetCookie()
      .some(
        (line) =>
          line.startsWith(
            `${viaWeb ? "__Host" : "__Secure"}-tailos.session_token=`,
          ) &&
          line.includes("HttpOnly") &&
          line.includes("Secure") &&
          !line.includes("Domain=") &&
          line.includes("Path=/") &&
          line.includes("SameSite=Lax"),
      ),
  );
  expect(
    (
      await request("/account", {
        headers: {
          Cookie: sessionCookie.replaceAll(
            "tailos.session_token",
            "better-auth.session_token",
          ),
        },
      })
    ).status,
  ).toBe(401);
  const auth = createLoginAuth(env);
  assert(auth);
  const current = await auth.api.getSession({
    headers: new Headers({ Cookie: sessionCookie }),
  });
  assert(current);
  expect(current.user.id).toBe(await findOnlyGithubUser(DB));
  expect(current.user.id).toMatch(/^[\da-f-]{36}$/);
  expect(
    await DB.prepare(
      "SELECT account_id, access_token, refresh_token FROM auth_accounts",
    ).first(),
  ).toStrictEqual({
    account_id: "999",
    access_token: null,
    refresh_token: null,
  });
  expect((await finish(login)).headers.get("Location") ?? "").toMatch(
    /\/sign-in\?error=/,
  );

  // The path to return to survives both a finished and a cancelled login.
  const returnTo = "/diagnostics?runId=a&x=//evil.example";
  const query = `?${new URLSearchParams({ returnTo })}`;
  const returned = await finish(await start(query));
  expect(returned.headers.get("Location")).toBe(`${webOrigin}/sign-in${query}`);
  const { state, cookie } = await start(query);
  const cancelled = await router.request(
    `${callback}?${new URLSearchParams({ state, error: "access_denied" })}`,
    { headers: { Cookie: cookie } },
    env,
  );
  const failure = new URL(cancelled.headers.get("Location") ?? "");
  expect(failure.origin + failure.pathname).toBe(`${webOrigin}/sign-in`);
  expect(failure.searchParams.get("returnTo")).toBe(returnTo);
  expect(failure.searchParams.get("error")).toBe("access_denied");

  expect(
    (
      await request("/auth/logout", {
        method: "POST",
        headers: { Origin: "https://other.example", Cookie: sessionCookie },
      })
    ).status,
  ).toBe(403);
  const logout = await request("/auth/logout", {
    method: "POST",
    headers: { Origin: webOrigin, Cookie: sessionCookie },
  });
  expect(logout.status).toBe(303);
  expect(logout.headers.get("Location")).toBe(webOrigin + "/sign-in");
  expect(logout.headers.get("Cache-Control")).toBe("private, no-store");
  expect(
    await auth.api.getSession({
      headers: new Headers({ Cookie: sessionCookie }),
    }),
  ).toBe(null);
}

test("the production proxy rejects old signatures and closes the public browser API", async (t) => {
  const DB = await createTestDb(t);
  const bindings = testLoginBindings(DB);
  const { cookie } = await createTestOperator(bindings);
  const env = { ...bindings, TAILOS_BROWSER_API_VIA_WEB: "true" };
  const headers = { Cookie: cookie.replace("__Secure-", "__Host-") };

  expect(
    (
      await app.request(
        `${bindings.TAILOS_PUBLIC_ORIGIN}/v1/account`,
        { headers },
        env,
      )
    ).status,
  ).toBe(404);
  const url = `${bindings.TAILOS_WEB_ORIGIN}/api/v1/account`;
  expect((await app.request(url, { headers }, env)).status).toBe(404);
  expect((await browserProxy.request(url, { headers }, env)).status).toBe(401);
});
