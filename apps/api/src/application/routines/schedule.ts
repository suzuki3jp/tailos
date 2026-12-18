import * as v from "valibot";

function formatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    calendar: "iso8601",
    numberingSystem: "latn",
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
}

const timeZone = v.pipe(
  v.string(),
  v.maxLength(100),
  v.check((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
    try {
      formatter(value);
      return true;
    } catch {
      return false;
    }
  }, "Invalid IANA time zone"),
);
const integer = (min: number, max: number) =>
  v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const hour = integer(0, 23);
const time = { timeZone, hour };

export const schedule = v.variant("frequency", [
  v.strictObject({
    frequency: v.literal("hourly"),
    timeZone,
    minute: v.picklist([0, 15, 30, 45]),
  }),
  v.strictObject({ frequency: v.literal("daily"), ...time }),
  v.strictObject({
    frequency: v.literal("weekly"),
    ...time,
    weekday: integer(0, 6),
  }),
  v.strictObject({
    frequency: v.literal("monthly"),
    ...time,
    day: integer(1, 31),
  }),
]);
export type Schedule = v.InferOutput<typeof schedule>;

function wallTime(format: Intl.DateTimeFormat, at: number) {
  const parts = new Map(
    format.formatToParts(at).map(({ type, value }) => [type, Number(value)]),
  );
  return new Date(
    Date.UTC(
      Number(parts.get("year")),
      Number(parts.get("month")) - 1,
      Number(parts.get("day")),
      parts.get("hour"),
      parts.get("minute"),
    ),
  );
}

const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;

export function matchesSchedule(schedule: Schedule, scheduledAt: number) {
  const at = Math.floor(scheduledAt / minuteMs) * minuteMs;
  const format = formatter(schedule.timeZone);
  const local = wallTime(format, at);
  if (schedule.frequency === "hourly") {
    if (local.getUTCMinutes() !== schedule.minute) return false;
  } else if (
    local.getUTCMinutes() !== 0 ||
    local.getUTCHours() !== schedule.hour
  ) {
    return false;
  }
  if (schedule.frequency === "weekly" && local.getUTCDay() !== schedule.weekday)
    return false;
  if (schedule.frequency === "monthly" && local.getUTCDate() !== schedule.day)
    return false;

  // When the offset moves back, the same wall time may have already occurred.
  // Compare with the earlier instant using the difference between the offsets.
  const previous = at - dayMs;
  const rollback =
    wallTime(format, previous).getTime() + dayMs - local.getTime();
  return (
    rollback <= 0 ||
    wallTime(format, at - rollback).getTime() !== local.getTime()
  );
}
