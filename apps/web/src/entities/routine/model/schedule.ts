import type { Routine } from "../api/routines";

export type Schedule = Extract<
  Routine["trigger"],
  { type: "schedule" }
>["schedule"];

export const scheduleFrequencies = [
  { id: "hourly", label: "毎時" },
  { id: "daily", label: "毎日" },
  { id: "weekly", label: "毎週" },
  { id: "monthly", label: "毎月" },
] as const;

export const weekdays = [
  "日曜日",
  "月曜日",
  "火曜日",
  "水曜日",
  "木曜日",
  "金曜日",
  "土曜日",
];

export function scheduleLabel(schedule: Schedule) {
  switch (schedule.frequency) {
    case "hourly":
      return `毎時 ${schedule.minute} 分`;
    case "daily":
      return `毎日 ${schedule.hour} 時`;
    case "weekly":
      return `毎週 ${weekdays[schedule.weekday]}の ${schedule.hour} 時`;
    case "monthly":
      return `毎月 ${schedule.day} 日の ${schedule.hour} 時`;
  }
}
