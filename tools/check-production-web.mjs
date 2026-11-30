import { setTimeout } from "node:timers/promises";
import { isAccessChallenge } from "./access.mjs";

const origin = "https://tailos.app";
const team = process.env.TAILOS_ACCESS_TEAM_DOMAIN;
const mode = process.argv[2];

function fetchWeb(path) {
  return fetch(new URL(path, origin), {
    redirect: "manual",
    signal: AbortSignal.timeout(8_000),
  });
}

if (mode === "access") {
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team ?? ""))
    throw new Error("Set TAILOS_ACCESS_TEAM_DOMAIN before deploying.");
  const paths = [
    "/",
    "/health/probe",
    "/favicon.ico",
    "/api/v1/account",
    "/api/v1/auth/callback/github",
  ];
  await Promise.all(
    paths.map(async (path) => {
      const response = await fetchWeb(path);
      if (!isAccessChallenge(response, team))
        throw new Error(
          `Cloudflare Access did not challenge ${origin}${path} (HTTP ${response.status}).`,
        );
    }),
  );
} else if (mode === "health") {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetchWeb("/health");
      if (response.ok) {
        const body = await response.json();
        if (body.status === "ok" && body.service === "tailos-web") break;
      }
    } catch {
      // A new Web deployment can take time to become ready.
    }
    if (attempt === 12) throw new Error("The public Web health check failed.");
    await setTimeout(10_000);
  }
} else throw new Error("Choose access or health.");
