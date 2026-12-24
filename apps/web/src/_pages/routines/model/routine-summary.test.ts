import { expect, test } from "vitest";
import { modelLabel, triggerConditions, triggerEvent } from "./routine-summary";

test("shows the model and effort, naming the provider when it picks the model", () => {
  expect(
    modelLabel({ engine: "codex", model: "gpt-6.1-sol", effort: "high" }),
  ).toBe("gpt-6.1-sol / high");
  expect(modelLabel({ engine: "claude" })).toBe("Claude default / default");
});

test("describes each trigger by its GitHub event and conditions", () => {
  const label = {
    type: "github.issue-label" as const,
    labels: ["tailos:run", "urgent"],
    allowedActors: ["alice"],
  };
  const comment = {
    type: "github.issue-comment" as const,
    allowedActors: ["alice"],
  };
  expect([triggerEvent(label), triggerConditions(label)]).toEqual([
    "labeled",
    ["tailos:run", "urgent"],
  ]);
  expect([triggerEvent(comment), triggerConditions(comment)]).toEqual([
    "commented",
    [],
  ]);
});
