/**
 * Keeps tests in the test process unless a separate one is what they verify.
 *
 * A test that starts workerd, a CLI or a browser is slower and has more ways
 * to fail. Each file allowed to do so is listed with the behavior that an
 * in-process test cannot verify. See .agents/skills/testing/SKILL.md.
 */
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export const processTests = new Map([
  [
    "apps/api/scripts/deploy.test.mjs",
    "exit codes and Wrangler calls of the deploy script",
  ],
  [
    "apps/api/src/bootstrap/mcp-worker.test.ts",
    "the MCP SDK in the deployed workerd compatibility profile",
  ],
  [
    "apps/api/src/infrastructure/cloudflare/credential-broker.test.ts",
    "Durable Object storage and outbound redirects in workerd",
  ],
  [
    "apps/api/src/infrastructure/cloudflare/session-stream.test.ts",
    "WebSocket upgrades and delivery through a Durable Object in workerd",
  ],
  [
    "apps/api/src/infrastructure/cloudflare/testing.ts",
    "the shared workerd fixture",
  ],
  [
    "apps/api/src/infrastructure/d1/testing.test.ts",
    "that the in-memory D1 and R2 behave like Miniflare",
  ],
  [
    "apps/api/src/infrastructure/diagnostics/redact-worker.test.ts",
    "the bundled redactor in workerd",
  ],
  [
    "apps/api/src/infrastructure/github/app.test.ts",
    "outbound redirects in workerd",
  ],
  [
    "apps/runner/src/browser-mcp.test.ts",
    "the relay to the pinned Playwright MCP process",
  ],
  [
    "apps/runner/src/codex-agent.test.ts",
    "the stdio protocol with an agent process",
  ],
  [
    "apps/runner/src/codex-resume.test.ts",
    "that the real Codex CLI resumes a saved thread",
  ],
  ["apps/runner/src/git-workspace.test.ts", "the results of real Git commands"],
  [
    "lint/internal-dependencies.test.mjs",
    "workspace discovery through real Git",
  ],
  ["lint/no-nested-ternary.test.mjs", "the rule as Oxlint runs it"],
  [
    "lint/web-architecture.test.mjs",
    "the rules as Oxlint and Steiger run them",
  ],
  ["tools/pdr/pdr.test.mjs", "the CLI's exit codes and Git diffs"],
  [
    "tools/preview/deploy.test.mjs",
    "exit codes and Wrangler calls of the preview script",
  ],
]);

const testModule = /(?:\.(?:test|spec)|(?:^|\/)testing)\.[cm]?[jt]sx?$/;
const workerdFixture =
  /^apps\/api\/src\/infrastructure\/cloudflare\/testing(?:\.ts)?$/;
// Only tests use these, so a helper under any file name counts as a test.
const testRuntime =
  /^(?:miniflare|@cloudflare\/vitest-pool-workers|@playwright\/test|playwright(?:-core)?|puppeteer(?:-core)?|testcontainers)(?:\/|$)/;
const processModule = /^(?:(?:node:)?child_process|wrangler)(?:\/|$)/;

export default {
  meta: { name: "tailos-tests" },
  rules: {
    "test-size": {
      create(context) {
        const filename = resolve(context.filename);
        const path = relative(root, filename).replaceAll("\\", "/");
        if (path.startsWith("../") || processTests.has(path)) return {};
        const isTest = testModule.test(path);

        function startsProcess(specifier) {
          if (testRuntime.test(specifier)) return true;
          if (!isTest) return false;
          if (processModule.test(specifier)) return true;
          let target;
          if (specifier.startsWith("@/"))
            target = resolve(root, "apps/api/src", specifier.slice(2));
          else if (specifier.startsWith("."))
            target = resolve(dirname(filename), specifier);
          return (
            target !== undefined &&
            path.startsWith("apps/api/") &&
            workerdFixture.test(relative(root, target).replaceAll("\\", "/"))
          );
        }

        function check(node, source) {
          const specifier = source?.value;
          if (typeof specifier !== "string" || !startsProcess(specifier))
            return;
          context.report({
            node,
            message: `Tests must stay in the test process, but ${specifier} starts another one. For D1 and R2, use createTestDb or createTestBindings from apps/api/src/infrastructure/d1/testing.ts; for other dependencies, inject an in-process stand-in. Only when the separate process is what the test verifies, add the file and that reason to processTests in lint/test-size.mjs. See .agents/skills/testing/SKILL.md.`,
          });
        }

        return {
          ImportDeclaration(node) {
            if (node.importKind !== "type") check(node, node.source);
          },
          ExportNamedDeclaration(node) {
            if (node.exportKind !== "type") check(node, node.source);
          },
          ExportAllDeclaration(node) {
            if (node.exportKind !== "type") check(node, node.source);
          },
          ImportExpression(node) {
            check(node, node.source);
          },
          CallExpression(node) {
            if (
              node.callee.type === "Identifier" &&
              node.callee.name === "require"
            )
              check(node, node.arguments[0]);
          },
        };
      },
    },
  },
};
