import type { Bindings } from "@/bindings.ts";
import { GitHubApp } from "@/infrastructure/github/app.ts";

export function githubApp(env: Bindings) {
  if (!env.TAILOS_GH_APP_ID || !env.TAILOS_GH_APP_PRIVATE_KEY)
    throw new Error("GitHub App is not configured");
  return new GitHubApp({
    appId: env.TAILOS_GH_APP_ID,
    privateKey: env.TAILOS_GH_APP_PRIVATE_KEY,
  });
}
