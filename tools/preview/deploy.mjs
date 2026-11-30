import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { readLoginConfig } from "../../apps/api/scripts/login-config.mjs";
import { webBrowserApiPath } from "../../packages/core/src/auth.ts";
import { accessBindings, isAccessChallenge } from "../access.mjs";
import { cloudflare, previewDatabase } from "./cloudflare.mjs";
import {
  findApiDeploymentOrigin,
  previewName,
  webPreviewOrigin,
  workers,
} from "./config.mjs";

const [number, sha, artifactDir] = process.argv.slice(2);
const name = previewName(number);
if (!/^[\da-f]{40}$/.test(sha ?? "")) throw new Error("Invalid commit SHA");
const web = webPreviewOrigin(name);
const access = accessBindings(process.env);
const digest = (key, purpose) =>
  createHmac("sha256", key).update(`${purpose}:${name}`).digest("base64url");
const login = readLoginConfig(process.env, web);
if (!login.secrets.BETTER_AUTH_SECRET)
  throw new Error("Missing Preview OAuth credentials");
const secret = digest(login.secrets.BETTER_AUTH_SECRET, "proxy");
login.secrets.BETTER_AUTH_SECRET = digest(
  login.secrets.BETTER_AUTH_SECRET,
  "session",
);
const githubAppId = process.env.TAILOS_PREVIEW_GH_APP_ID?.trim();
const githubAppKey = process.env.TAILOS_PREVIEW_GH_APP_PRIVATE_KEY;
if (
  (githubAppId || githubAppKey) &&
  (!/^[1-9]\d*$/.test(githubAppId ?? "") || !githubAppKey?.trim())
)
  throw new Error(
    "Configure both TAILOS_PREVIEW_GH_APP_ID (numeric App ID) and TAILOS_PREVIEW_GH_APP_PRIVATE_KEY for the Preview GitHub App",
  );

const bucket = {
  binding: "RUN_ARTIFACTS",
  bucket_name: "tailos-preview-run-artifacts",
};
const [database, r2] = await Promise.all([
  previewDatabase(),
  cloudflare(`r2/buckets/${bucket.bucket_name}`),
]);
if (r2.result?.name !== bucket.bucket_name)
  throw new Error(
    "Cloudflare R2 binding must point to the named Preview bucket",
  );

const temp = mkdtempSync(join(tmpdir(), "tailos-preview-"));
const artifacts = resolve(artifactDir);
const wranglerEnv = {
  PATH: process.env.PATH,
  CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
  CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  WRANGLER_SEND_METRICS: "false",
  CI: "true",
};
function deploy(kind, config, secrets) {
  const configPath = join(temp, `${kind}.json`);
  const secretPath = join(temp, `${kind}-secrets.json`);
  const outputPath = join(temp, `${kind}-output.ndjson`);
  writeFileSync(
    configPath,
    JSON.stringify({
      name: workers[kind],
      compatibility_date: "2026-10-06",
      compatibility_flags: ["nodejs_compat"],
      workers_dev: false,
      preview_urls: kind === "api",
      no_bundle: true,
      ...config,
    }),
    { mode: 0o600 },
  );
  writeFileSync(secretPath, JSON.stringify(secrets), { mode: 0o600 });
  execFileSync(
    "pnpm",
    [
      "--filter",
      `@tailos/${kind}`,
      "exec",
      "wrangler",
      "preview",
      "--config",
      configPath,
      "--name",
      name,
      "--tag",
      sha,
      "--ignore-base-config",
      "--secrets-file",
      secretPath,
      "--json",
    ],
    {
      env: { ...wranglerEnv, WRANGLER_OUTPUT_FILE_PATH: outputPath },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  // Wrangler can log additional modules to stdout even with --json.
  const output = readFileSync(outputPath, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .find(({ type, version }) => type === "preview" && version === 1);
  if (output?.worker_name !== workers[kind] || output.preview_name !== name)
    throw new Error(
      `Wrangler did not report deployment of ${workers[kind]}/${name}`,
    );
  if (
    kind === "web" &&
    !output.preview_urls?.some((url) => new URL(url).origin === web)
  )
    throw new Error(`Configure the Web Preview custom domain for ${web}`);
  return output;
}

async function verify(origin, healthPath, isReady, headers) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const response = await fetch(new URL(healthPath, origin), {
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
      });
      if (await isReady(response)) return;
    } catch {
      // A new Preview's DNS and TLS can take time to become ready.
    }
    await setTimeout(10_000);
  }
  throw new Error(`Preview did not become ready at ${origin}${healthPath}`);
}

const serviceIs = (service) => async (response) => {
  if (!response.ok) return false;
  const body = await response.json();
  return body.status === "ok" && body.service === service;
};

try {
  const proxy = { TAILOS_PREVIEW_PROXY_SECRET: secret };
  const apiDeployment = deploy(
    "api",
    {
      main: join(artifacts, "api/preview.js"),
      previews: {
        vars: {
          ...login.vars,
          // Override Wrangler's inheritance of omitted secrets when the App is disabled.
          ...(githubAppId
            ? { TAILOS_GH_APP_ID: githubAppId }
            : { TAILOS_GH_APP_PRIVATE_KEY: "" }),
          TAILOS_WEB_ORIGIN: web,
          TAILOS_BROWSER_API_VIA_WEB: "true",
          TAILOS_PREVIEW: "true",
        },
        d1_databases: [database],
        r2_buckets: [bucket],
        observability: { enabled: true, redact_query_string: true },
      },
    },
    {
      ...login.secrets,
      ...proxy,
      ...(githubAppKey ? { TAILOS_GH_APP_PRIVATE_KEY: githubAppKey } : {}),
    },
  );
  const apiDeploymentOrigin = findApiDeploymentOrigin(apiDeployment);
  const apiHeaders = { "X-Tailos-Preview-Proxy": secret };
  await verify(
    apiDeploymentOrigin,
    "/health",
    serviceIs("tailos-api"),
    apiHeaders,
  );
  await verify(
    apiDeploymentOrigin,
    `${webBrowserApiPath}/account`,
    (response) => response.status === 401,
    apiHeaders,
  );
  const loginStart = await fetch(
    new URL(`${webBrowserApiPath}/auth/login`, apiDeploymentOrigin),
    {
      method: "POST",
      headers: { ...apiHeaders, Origin: web },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    },
  );
  const location = URL.parse(loginStart.headers.get("Location") ?? "");
  if (
    loginStart.status !== 303 ||
    location?.origin !== "https://github.com" ||
    location.pathname !== "/login/oauth/authorize" ||
    location.searchParams.get("redirect_uri") !==
      `${web}${webBrowserApiPath}/auth/callback/github`
  )
    throw new Error(
      "Preview login did not start with the expected GitHub callback",
    );
  deploy(
    "web",
    {
      main: join(artifacts, "web/server/index.js"),
      rules: [{ type: "ESModule", globs: ["**/*.js", "**/*.mjs"] }],
      assets: {
        directory: join(artifacts, "web/client"),
        binding: "ASSETS",
        run_worker_first: [webBrowserApiPath, `${webBrowserApiPath}/*`],
      },
      previews: {
        vars: { ...access, TAILOS_PREVIEW_API_ORIGIN: apiDeploymentOrigin },
        images: { binding: "IMAGES" },
      },
    },
    proxy,
  );
  // The PR Worker never receives an Access credential from CI.
  const challenged = (response) =>
    isAccessChallenge(response, access.TAILOS_ACCESS_TEAM_DOMAIN);
  await Promise.all(
    ["/", "/health", "/favicon.ico", `${webBrowserApiPath}/account`].map(
      (path) => verify(web, path, challenged),
    ),
  );
  process.stdout.write(`Preview: ${web} (${sha})\n`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `url=${web}\n`);
