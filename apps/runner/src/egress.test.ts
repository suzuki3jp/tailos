import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  githubTokenPlaceholder,
  prepareGitHubCli,
  trustEnvironment,
} from "@/egress.ts";

test("passes on only the CA settings the entrypoint made", () => {
  expect(
    trustEnvironment({
      SSL_CERT_FILE: "/app/tls/ca-bundle.pem",
      GIT_SSL_CAINFO: "/app/tls/ca-bundle.pem",
      NODE_EXTRA_CA_CERTS: "",
      GH_TOKEN: "unrelated",
    }),
  ).toEqual({
    SSL_CERT_FILE: "/app/tls/ca-bundle.pem",
    GIT_SSL_CAINFO: "/app/tls/ca-bundle.pem",
  });
  expect(trustEnvironment({})).toEqual({});
});

test("gives gh a placeholder token that only the egress Worker replaces", async (t) => {
  const home = await mkdtemp(join(tmpdir(), "tailos-gh-"));
  t.onTestFinished(() => rm(home, { recursive: true, force: true }));
  await prepareGitHubCli(home);
  const hosts = join(home, ".config", "gh", "hosts.yml");
  expect(await readFile(hosts, "utf8")).toBe(
    `github.com:\n    oauth_token: ${githubTokenPlaceholder}\n    git_protocol: https\n`,
  );
  expect((await stat(hosts)).mode & 0o777).toBe(0o600);
});
