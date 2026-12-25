import * as v from "valibot";
import { expect, test } from "vitest";
import {
  currentInstructions,
  implementationPrompt,
  legacyImplementationPrompt,
  routineSettings,
} from "./routines.ts";

test("a Turn carrying an old default prompt gets the current one", () => {
  expect(currentInstructions(legacyImplementationPrompt)).toBe(
    implementationPrompt,
  );
  expect(currentInstructions("Plan it my way.")).toBe("Plan it my way.");
  expect(currentInstructions(undefined)).toBeUndefined();
});

test("reads a comment Trigger saved with the removed command", () => {
  const settings = {
    name: "Issue planning",
    enabled: true,
    allowedActors: ["octocat"],
    engine: "codex",
    prompt: "Plan the issue.",
  };
  const trigger = { version: 1, type: "github.issue-comment" };
  expect(
    v.parse(routineSettings, {
      ...settings,
      trigger: { ...trigger, command: "plan" },
    }),
  ).toEqual({ ...settings, trigger });
});
