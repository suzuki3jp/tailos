import { expect, test } from "vitest";
import {
  currentInstructions,
  implementationPrompt,
  legacyImplementationPrompt,
  type RoutineSettings,
} from "./routines.ts";
import { readSettings, storedConfig } from "./single-trigger.ts";

test("a Turn carrying an old default prompt gets the current one", () => {
  expect(currentInstructions(legacyImplementationPrompt)).toBe(
    implementationPrompt,
  );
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

test("saves one Trigger in the shape the previous version reads, and more in the new one", () => {
  const label = (...labels: string[]): RoutineSettings => ({
    ...common,
    triggers: [
      { type: "github.issue-label", labels, allowedActors: ["octocat"] },
    ],
  });
  expect(JSON.parse(storedConfig(label("build")))).toEqual({
    ...common,
    trigger: { version: 1, type: "github.issue-label", label: "build" },
    allowedActors: ["octocat"],
  });
  for (const settings of [
    label("build"),
    label("build", "urgent"),
    {
      ...common,
      triggers: [
        ...label("build").triggers,
        {
          type: "schedule" as const,
          schedule: {
            frequency: "daily" as const,
            timeZone: "UTC",
            hour: 9,
          },
        },
      ],
    },
  ])
    expect(readSettings(storedConfig(settings))).toEqual(settings);
});
