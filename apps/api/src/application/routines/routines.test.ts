import { expect, test } from "vitest";
import {
  currentInstructions,
  implementationPrompt,
  legacyImplementationPrompts,
} from "./routines.ts";
import { readSettings } from "./single-trigger.ts";

test("a Turn carrying an old default prompt gets the current one", () => {
  for (const prompt of legacyImplementationPrompts)
    expect(currentInstructions(prompt)).toBe(implementationPrompt);
  expect(currentInstructions("Plan it my way.")).toBe("Plan it my way.");
  expect(currentInstructions(undefined)).toBeUndefined();
});

const common = {
  name: "Issue planning",
  enabled: true,
  engine: "codex",
  prompt: "Plan the issue.",
} as const;

test("reads a comment Trigger saved with the removed command", () => {
  expect(
    readSettings(
      JSON.stringify({
        ...common,
        trigger: { version: 1, type: "github.issue-comment", command: "plan" },
        allowedActors: ["octocat"],
      }),
    ),
  ).toEqual({
    ...common,
    triggers: [{ type: "github.issue-comment", allowedActors: ["octocat"] }],
  });
});

test("reads settings saved with a single Trigger, and those with several as they are", () => {
  const read = (settings: object) =>
    readSettings(JSON.stringify({ ...common, ...settings })).triggers;
  const schedule = { frequency: "daily", timeZone: "UTC", hour: 9 };
  expect(
    read({
      trigger: { version: 1, type: "github.issue-label", label: "build" },
      allowedActors: ["octocat"],
    }),
  ).toEqual([
    {
      type: "github.issue-label",
      labels: ["build"],
      allowedActors: ["octocat"],
    },
  ]);
  expect(
    read({
      trigger: { version: 1, type: "schedule", schedule },
      allowedActors: [],
    }),
  ).toEqual([{ type: "schedule", schedule }]);
  const triggers = [
    {
      type: "github.issue-label",
      labels: ["build", "urgent"],
      allowedActors: ["octocat"],
    },
    { type: "schedule", schedule },
  ];
  expect(read({ triggers })).toEqual(triggers);
});
