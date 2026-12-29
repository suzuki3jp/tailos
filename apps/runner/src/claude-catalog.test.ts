import { readFile } from "node:fs/promises";
import { claudeCatalogVersion, claudeModels } from "@tailos/core/models";
import { expect, test } from "vitest";

test("the model catalog matches the Agent SDK the Runner installs", async () => {
  const dockerfile = await readFile(
    new URL("../Dockerfile", import.meta.url),
    "utf8",
  );
  const installed = /^ENV TAILOS_CLAUDE_AGENT_SDK_VERSION=(\S+)$/m.exec(
    dockerfile,
  )?.[1];
  // Check supportedModels() both with defaults and with each older ID selected.
  expect(installed).toBe(claudeCatalogVersion);
});

test.each([
  ["claude-opus-5-6", "claude-opus-5-5"],
  ["claude-sonnet-5-6", "claude-sonnet-5-5"],
  ["claude-fable-5-2", "claude-fable-5-1"],
])("%s keeps %s in More models", (current, previous) => {
  expect(claudeModels.find(({ model }) => model === current)).toBeDefined();
  expect(claudeModels.find(({ model }) => model === current)?.more).toBeFalsy();
  expect(claudeModels.find(({ model }) => model === previous)?.more).toBe(true);
});
