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

test("Fable 5.1 stays in More models alongside the current Fable", () => {
  const current = claudeModels.filter((model) => !model.more);
  const more = claudeModels.filter((model) => model.more);
  expect(current.map(({ model }) => model)).toContain("claude-fable-5-2");
  expect(more.map(({ model }) => model)).toContain("claude-fable-5-1");
});
