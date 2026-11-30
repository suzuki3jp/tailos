import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, test, vi } from "vitest";
import { hasAccess } from "./access";

test("requires a signed, unexpired Access assertion for the destination application", async () => {
  const env = {
    TAILOS_ACCESS_TEAM_DOMAIN: "tailos-test.cloudflareaccess.com",
    TAILOS_ACCESS_AUD: "web",
  };
  const issuer = `https://${env.TAILOS_ACCESS_TEAM_DOMAIN}`;
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = { ...(await exportJWK(publicKey)), kid: "test" };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url) => {
      expect(String(url)).toBe(`${issuer}/cdn-cgi/access/certs`);
      return Response.json({ keys: [key] });
    });
  try {
    const sign = (aud: string, expiration = "5 minutes") =>
      new SignJWT({})
        .setProtectedHeader({ alg: "RS256", kid: key.kid })
        .setIssuer(issuer)
        .setAudience(aud)
        .setExpirationTime(expiration)
        .sign(privateKey);
    const check = (path: string, assertion?: string) =>
      hasAccess(
        new Request(`https://tailos.app${path}`, {
          headers: assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {},
        }),
        env,
      );
    const web = await sign("web");
    const otherApp = await sign("other-app");
    expect(await check("/")).toBe(false);
    expect(await check("/", web)).toBe(true);
    expect(await check("/", otherApp)).toBe(false);
    expect(await check("/health", web)).toBe(true);
    expect(await check("/", await sign("web", "1 minute ago"))).toBe(false);
    const [header, payload] = web.split(".");
    expect(await check("/", `${header}.${payload}.invalid-signature`)).toBe(
      false,
    );
    expect(fetch).toHaveBeenCalledOnce();
  } finally {
    fetch.mockRestore();
  }
});
