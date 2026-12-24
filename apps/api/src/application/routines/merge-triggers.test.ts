import { expect, test } from "vitest";
import { mergeTriggers } from "./merge-triggers.ts";
import type { RoutineTrigger } from "./routines.ts";

const label = (labels: string[], allowedActors: string[]): RoutineTrigger => ({
  type: "github.issue-label",
  labels,
  allowedActors,
});
const comment = (...allowedActors: string[]): RoutineTrigger => ({
  type: "github.issue-comment",
  allowedActors,
});
const cron = (hour: number): RoutineTrigger => ({
  type: "schedule",
  schedule: { frequency: "daily", timeZone: "UTC", hour },
});

test("merges labels of the same users, users of the same condition, and equal schedules", () => {
  expect(
    mergeTriggers([
      label(["build"], ["alice", "Bob"]),
      cron(9),
      comment("alice"),
      label(["urgent", "build"], ["bob", "ALICE"]),
      cron(9),
      comment("carol", "Alice"),
      cron(10),
    ]),
  ).toEqual([
    label(["build", "urgent"], ["alice", "Bob"]),
    cron(9),
    comment("alice", "carol"),
    cron(10),
  ]);
});

test("a merge can make another one possible", () => {
  expect(
    mergeTriggers([
      label(["a"], ["alice"]),
      label(["a", "b"], ["bob"]),
      label(["b"], ["alice"]),
    ]),
  ).toEqual([label(["a", "b"], ["alice", "bob"])]);
});

test("keeps Triggers apart when merging would let someone start more", () => {
  const triggers = [
    label(["build"], ["alice"]),
    label(["urgent"], ["bob"]),
    label(["build", "Build"], ["carol"]),
    { type: "github.pr-opened" as const, allowedActors: ["alice"] },
    { type: "github.pr-updated" as const, allowedActors: ["alice"] },
  ];
  expect(mergeTriggers(triggers)).toEqual(triggers);
});

test("keeps Triggers apart when one could not hold both", () => {
  const actors = (prefix: string) =>
    Array.from({ length: 60 }, (_, i) => `${prefix}${i}`);
  const triggers = [comment(...actors("a")), comment(...actors("b"))];
  expect(mergeTriggers(triggers)).toEqual(triggers);
});
