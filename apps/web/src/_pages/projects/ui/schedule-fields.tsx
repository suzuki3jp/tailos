import { Select } from "@/shared/ui/design-systems";
import {
  scheduleFrequencies,
  weekdays,
  type Schedule,
} from "@/entities/routine";

const quarterHours = [0, 15, 30, 45] as const;
const numbers = (length: number, start = 0) =>
  Array.from({ length }, (_, i) => ({
    id: String(i + start),
    label: String(i + start),
  }));
const minutes = quarterHours.map((minute) => ({
  id: String(minute),
  label: String(minute).padStart(2, "0"),
}));
const hours = numbers(24);
const days = numbers(31, 1);
const weekdayOptions = weekdays.map((label, i) => ({ id: String(i), label }));

function changeFrequency(
  schedule: Schedule,
  frequency: Schedule["frequency"],
): Schedule {
  const { timeZone } = schedule;
  const hour = schedule.frequency === "hourly" ? 10 : schedule.hour;
  switch (frequency) {
    case "hourly":
      return { frequency, timeZone, minute: 0 };
    case "daily":
      return { frequency, timeZone, hour };
    case "weekly":
      return { frequency, timeZone, hour, weekday: 1 };
    case "monthly":
      return { frequency, timeZone, hour, day: 1 };
  }
}

export function ScheduleFields({
  schedule,
  onChange,
}: {
  schedule: Schedule;
  onChange(schedule: Schedule): void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">実行スケジュール</legend>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Select
          aria-label="頻度"
          options={scheduleFrequencies}
          value={schedule.frequency}
          onValueChange={(id) => {
            const choice = scheduleFrequencies.find(
              (option) => option.id === id,
            );
            if (choice && choice.id !== schedule.frequency)
              onChange(changeFrequency(schedule, choice.id));
          }}
        />
        {schedule.frequency === "weekly" && (
          <>
            <Select
              aria-label="曜日"
              options={weekdayOptions}
              value={String(schedule.weekday)}
              onValueChange={(id) => {
                if (id !== null) onChange({ ...schedule, weekday: Number(id) });
              }}
            />
            <span>の</span>
          </>
        )}
        {schedule.frequency === "monthly" && (
          <>
            <Select
              aria-label="日付"
              options={days}
              value={String(schedule.day)}
              onValueChange={(id) => {
                if (id !== null) onChange({ ...schedule, day: Number(id) });
              }}
            />
            <span>日の</span>
          </>
        )}
        {schedule.frequency === "hourly" ? (
          <>
            <Select
              aria-label="分"
              options={minutes}
              value={String(schedule.minute)}
              onValueChange={(id) => {
                const minute = quarterHours.find(
                  (value) => String(value) === id,
                );
                if (minute !== undefined) onChange({ ...schedule, minute });
              }}
            />
            <span>分にトリガー</span>
          </>
        ) : (
          <>
            <Select
              aria-label="時"
              options={hours}
              value={String(schedule.hour)}
              onValueChange={(id) => {
                if (id !== null) onChange({ ...schedule, hour: Number(id) });
              }}
            />
            <span>時にトリガー</span>
          </>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        タイムゾーン {schedule.timeZone}
      </p>
    </fieldset>
  );
}
