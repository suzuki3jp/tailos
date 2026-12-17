import { expect, test } from "vitest";
import * as v from "valibot";
import { matchesSchedule, schedule } from "./schedule.ts";

test.each([
  [
    { frequency: "hourly", minute: 15, timeZone: "Asia/Kolkata" },
    "2026-12-16T23:45:00Z",
    true,
  ],
  [
    { frequency: "hourly", minute: 15, timeZone: "Asia/Kolkata" },
    "2026-12-16T23:15:00Z",
    false,
  ],
  [
    { frequency: "weekly", weekday: 4, hour: 8, timeZone: "Asia/Tokyo" },
    "2026-12-16T23:00:00Z",
    true,
  ],
  [
    { frequency: "monthly", day: 31, hour: 23, timeZone: "America/New_York" },
    "2026-05-01T03:00:00Z",
    false,
  ],
  [
    { frequency: "monthly", day: 31, hour: 23, timeZone: "America/New_York" },
    "2026-06-01T03:00:00Z",
    true,
  ],
  [
    { frequency: "daily", hour: 2, timeZone: "America/New_York" },
    "2026-03-08T07:00:00Z",
    false,
  ],
  [
    { frequency: "daily", hour: 1, timeZone: "America/New_York" },
    "2026-11-01T05:00:00Z",
    true,
  ],
  [
    { frequency: "daily", hour: 1, timeZone: "America/New_York" },
    "2026-11-01T06:00:00Z",
    false,
  ],
  [
    { frequency: "hourly", minute: 45, timeZone: "Australia/Lord_Howe" },
    "2026-04-04T14:45:00Z",
    true,
  ],
  [
    { frequency: "hourly", minute: 45, timeZone: "Australia/Lord_Howe" },
    "2026-04-04T15:15:00Z",
    false,
  ],
] as const)("%j at %s matches: %s", (rule, instant, expected) => {
  expect(matchesSchedule(rule, Date.parse(instant))).toBe(expected);
});

test.each([
  { frequency: "hourly", minute: 10, timeZone: "UTC" },
  { frequency: "daily", hour: 24, timeZone: "UTC" },
  { frequency: "weekly", weekday: 7, hour: 10, timeZone: "UTC" },
  { frequency: "monthly", day: 0, hour: 10, timeZone: "UTC" },
  { frequency: "daily", hour: 10, timeZone: "+09:00" },
  { frequency: "daily", hour: 10, timeZone: "Somewhere/Unknown" },
])("rejects invalid schedule %j", (rule) => {
  expect(v.safeParse(schedule, rule).success).toBe(false);
});
