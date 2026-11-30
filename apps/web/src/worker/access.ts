import { createRemoteJWKSet, jwtVerify } from "jose";

export type AccessBindings = {
  TAILOS_ACCESS_TEAM_DOMAIN?: string;
  TAILOS_ACCESS_AUD?: string;
};

let keys:
  | { issuer: string; get: ReturnType<typeof createRemoteJWKSet> }
  | undefined;

export async function hasAccess(request: Request, env: AccessBindings) {
  const aud = env.TAILOS_ACCESS_AUD;
  const domain = env.TAILOS_ACCESS_TEAM_DOMAIN ?? "";
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!aud || !assertion || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain))
    return false;

  const issuer = `https://${domain}`;
  if (keys?.issuer !== issuer)
    keys = {
      issuer,
      get: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)),
    };
  try {
    await jwtVerify(assertion, keys.get, {
      issuer,
      audience: aud,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    return true;
  } catch {
    return false;
  }
}
