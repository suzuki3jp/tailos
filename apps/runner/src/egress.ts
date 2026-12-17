import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Where the container's trust settings live. The entrypoint adds the CA that
 * Cloudflare uses for intercepted GitHub traffic when the Run has one.
 */
const trustVariables = [
  "SSL_CERT_FILE",
  "GIT_SSL_CAINFO",
  "NODE_EXTRA_CA_CERTS",
] as const;

/** The CA settings that the Runner's own git and the Agent's commands need. */
export function trustEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  return Object.fromEntries(
    trustVariables.flatMap((name) => {
      const value = env[name];
      return value ? [[name, value]] : [];
    }),
  );
}

/**
 * gh refuses to run without a token. The real token is added to GitHub
 * requests outside the container, so the Agent gets only a placeholder.
 * Claude Code removes GH_TOKEN from command environments, so the placeholder
 * goes in gh's configuration under the Agent's HOME instead.
 */
export const githubTokenPlaceholder = "tailos-egress-placeholder";
export async function prepareGitHubCli(home: string) {
  const directory = join(home, ".config", "gh");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(
    join(directory, "hosts.yml"),
    [
      "github.com:",
      `    oauth_token: ${githubTokenPlaceholder}`,
      "    git_protocol: https",
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
}
