import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import plugin, { processTests } from "./test-size.mjs";

const absolute = (path) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

function lintImport(path, specifier, importKind = "value") {
  const messages = [];
  plugin.rules["test-size"]
    .create({
      filename: absolute(path),
      report: ({ message }) => messages.push(message),
    })
    .ImportDeclaration?.({ source: { value: specifier }, importKind });
  return messages;
}

const handlerTest = "apps/api/src/presentation/http/handlers/new.test.ts";

test("rejects tests and fixtures that start another process", () => {
  for (const [path, specifier] of [
    [handlerTest, "miniflare"],
    [handlerTest, "node:child_process"],
    [handlerTest, "wrangler"],
    [handlerTest, "@/infrastructure/cloudflare/testing.ts"],
    ["apps/api/src/infrastructure/cloudflare/new.test.ts", "./testing.ts"],
    ["apps/api/src/infrastructure/d1/testing.ts", "miniflare"],
    ["apps/api/src/application/new.spec.ts", "node:child_process"],
    [
      "apps/api/src/application/new.spec.ts",
      "@/infrastructure/cloudflare/testing.ts",
    ],
    ["apps/web/src/app/new.test.tsx", "@playwright/test"],
    ["tools/new.test.mjs", "child_process"],
  ]) {
    const [message, ...rest] = lintImport(path, specifier);
    assert.match(message ?? "", /createTestDb.*processTests/, path);
    assert.deepEqual(rest, []);
  }
});

test("rejects a test runtime hidden in a helper with another name", () => {
  assert.equal(
    lintImport("apps/api/src/infrastructure/d1/helper.ts", "miniflare").length,
    1,
  );
});

test("allows in-process fixtures, types, production processes and listed tests", () => {
  for (const [path, specifier, kind] of [
    [handlerTest, "@/infrastructure/d1/testing.ts"],
    [handlerTest, "node:sqlite"],
    [handlerTest, "miniflare", "type"],
    ["apps/runner/src/git-workspace.ts", "node:child_process"],
    ["apps/runner/src/git-workspace.test.ts", "node:child_process"],
  ])
    assert.deepEqual(lintImport(path, specifier, kind), [], path);
});

test("lists only existing files, each with a reason", () => {
  for (const [path, reason] of processTests) {
    assert.ok(existsSync(absolute(path)), `${path} no longer exists`);
    assert.ok(reason, `${path} needs a reason`);
  }
});
