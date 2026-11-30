import {
  browserApiOrigin,
  type LoginAuth,
} from "../../application/auth/login.ts";
import {
  directBrowserApiPath,
  loginSessionCookieName,
  previewLoginCookiePrefix,
  webBrowserApiPath,
  webLoginCookiePrefix,
} from "@tailos/core/auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  authAccounts,
  authVerifications,
  loginSessions,
  users,
} from "../d1/schema.ts";
import type { Bindings } from "@/bindings.ts";
import { createHmac } from "node:crypto";

const providerId = "github";
const loginPath = "/login";

export function createLoginAuth(env: Bindings) {
  const viaWeb = env.TAILOS_BROWSER_API_VIA_WEB === "true";
  const origin = browserApiOrigin(env);
  const webOrigin = env.TAILOS_WEB_ORIGIN;
  const secret = env.BETTER_AUTH_SECRET;
  const clientId = env.TAILOS_GITHUB_OAUTH_CLIENT_ID;
  const clientSecret = env.TAILOS_GITHUB_OAUTH_CLIENT_SECRET;
  if (!origin || !webOrigin || !secret || !clientId || !clientSecret)
    return null;

  if (viaWeb && new URL(origin).protocol !== "https:") return null;
  return betterAuth({
    baseURL: origin,
    basePath: `${viaWeb ? webBrowserApiPath : directBrowserApiPath}/auth`,
    trustedOrigins: [webOrigin],
    // The old cross-subdomain token stays unusable even if presented under the new name.
    secret: viaWeb
      ? createHmac("sha256", secret)
          .update("tailos.browser-session.host-only.v1")
          .digest("base64url")
      : secret,
    database: drizzleAdapter(drizzle(env.DB), {
      provider: "sqlite",
      schema: {
        user: users,
        account: authAccounts,
        session: loginSessions,
        verification: authVerifications,
      },
    }),
    advanced: {
      database: { generateId: "uuid" },
      ...(viaWeb
        ? {
            // Better Auth would otherwise add its own __Secure- prefix.
            useSecureCookies: false,
            defaultCookieAttributes: { secure: true },
            cookiePrefix:
              env.TAILOS_PREVIEW === "true"
                ? previewLoginCookiePrefix
                : webLoginCookiePrefix,
          }
        : { cookies: { session_token: { name: loginSessionCookieName } } }),
    },
    telemetry: { enabled: false },
    session: { disableSessionRefresh: true },
    socialProviders: {
      github: { clientId, clientSecret },
    },
    account: {
      accountLinking: { enabled: false },
      updateAccountOnSignIn: false,
    },
    databaseHooks: {
      account: {
        create: {
          async before(account) {
            return {
              data: {
                ...account,
                accessToken: null,
                refreshToken: null,
                idToken: null,
                accessTokenExpiresAt: null,
                refreshTokenExpiresAt: null,
              },
            };
          },
        },
      },
    },
    onAPIError: { errorURL: new URL(loginPath, webOrigin).href },
  });
}

export async function findOnlyGithubUser(db: Bindings["DB"]) {
  const accounts = await drizzle(db)
    .selectDistinct({ userId: authAccounts.userId })
    .from(authAccounts)
    .where(eq(authAccounts.providerId, providerId))
    .limit(2);
  return accounts.length === 1 ? accounts[0].userId : null;
}

export async function getLoginSession(
  env: Bindings,
  headers: Headers,
  auth: Pick<LoginAuth, "api"> | null = createLoginAuth(env),
) {
  const session = await auth?.api.getSession({ headers });
  if (!session) return null;
  const [account] = await drizzle(env.DB)
    .select({ id: authAccounts.id })
    .from(authAccounts)
    .where(
      and(
        eq(authAccounts.providerId, providerId),
        eq(authAccounts.userId, session.user.id),
      ),
    )
    .limit(1);
  return account ? session : null;
}
