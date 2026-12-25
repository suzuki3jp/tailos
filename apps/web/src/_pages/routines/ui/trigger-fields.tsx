"use client";

import { IconBrandGithub, IconRepeat } from "@tabler/icons-react";
import { validateLabels, type Schedule } from "@/entities/routine";
import { Select, TextField } from "@/shared/ui/design-systems";
import {
  requireActors,
  draftLabels,
  type GithubEvent,
  type TriggerDraft,
} from "../model/routine-form";

const kinds = [
  {
    id: "github",
    label: "GitHub event",
    icon: <IconBrandGithub aria-hidden="true" />,
  },
  { id: "schedule", label: "Cron", icon: <IconRepeat aria-hidden="true" /> },
] as const;

const events = [
  { id: "github.issue-label", label: "Issue: labeled" },
  { id: "github.issue-comment", label: "Issue: commented" },
  { id: "github.pr-opened", label: "PullRequest: opened" },
  { id: "github.pr-updated", label: "PullRequest: updated" },
  { id: "github.pr-commented", label: "PullRequest: commented" },
  { id: "github.pr-comment-deleted", label: "PullRequest: comment deleted" },
] as const satisfies readonly { id: GithubEvent; label: string }[];

const frequencies = [
  { id: "hourly", label: "Hourly" },
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
] as const satisfies readonly { id: Schedule["frequency"]; label: string }[];

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
].map((label, day) => ({ id: String(day), label }));
const days = Array.from({ length: 31 }, (_, i) => ({
  id: String(i + 1),
  label: `Day ${i + 1}`,
}));
const quarterHours = [0, 15, 30, 45] as const;
const minutes = quarterHours.map((minute) => ({
  id: String(minute),
  label: `:${String(minute).padStart(2, "0")}`,
}));
const hours = Array.from({ length: 24 }, (_, hour) => ({
  id: String(hour),
  label: `${String(hour).padStart(2, "0")}:00`,
}));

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

/** The zone's short name, such as JST, or its identifier if it has none. */
function timeZoneName(timeZone: string) {
  try {
    return (
      new Intl.DateTimeFormat("ja-JP", { timeZone, timeZoneName: "short" })
        .formatToParts(0)
        .find(({ type }) => type === "timeZoneName")?.value ?? timeZone
    );
  } catch {
    return timeZone;
  }
}

function ScheduleFields({
  schedule,
  onChange,
}: {
  schedule: Schedule;
  onChange: (schedule: Schedule) => void;
}) {
  return (
    <>
      <Select
        aria-label="Frequency"
        options={frequencies}
        value={schedule.frequency}
        onValueChange={(id) => {
          const choice = frequencies.find((option) => option.id === id);
          if (choice && choice.id !== schedule.frequency)
            onChange(changeFrequency(schedule, choice.id));
        }}
      />
      {schedule.frequency === "weekly" && (
        <Select
          aria-label="Weekday"
          options={weekdays}
          value={String(schedule.weekday)}
          onValueChange={(id) => {
            if (id !== null) onChange({ ...schedule, weekday: Number(id) });
          }}
        />
      )}
      {schedule.frequency === "monthly" && (
        <Select
          aria-label="Day of the month"
          options={days}
          value={String(schedule.day)}
          onValueChange={(id) => {
            if (id !== null) onChange({ ...schedule, day: Number(id) });
          }}
        />
      )}
      {schedule.frequency === "hourly" ? (
        <Select
          aria-label="Minute"
          options={minutes}
          value={String(schedule.minute)}
          onValueChange={(id) => {
            const minute = quarterHours.find((value) => String(value) === id);
            if (minute !== undefined) onChange({ ...schedule, minute });
          }}
        />
      ) : (
        <Select
          aria-label="Time"
          options={hours}
          value={String(schedule.hour)}
          onValueChange={(id) => {
            if (id !== null) onChange({ ...schedule, hour: Number(id) });
          }}
        />
      )}
      <span
        className="text-body text-foreground-strong"
        title={schedule.timeZone}
      >
        {timeZoneName(schedule.timeZone)}
      </span>
    </>
  );
}

/** One Trigger of the Routine form: its kind, then what it waits for. */
export function TriggerFields({
  trigger,
  onChange,
}: {
  trigger: TriggerDraft;
  onChange: (trigger: TriggerDraft) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <Select
          aria-label="Trigger type"
          options={kinds}
          value={trigger.kind}
          onValueChange={(id) => {
            const choice = kinds.find((option) => option.id === id);
            if (choice) onChange({ ...trigger, kind: choice.id });
          }}
        />
        {trigger.kind === "schedule" ? (
          <ScheduleFields
            schedule={trigger.schedule}
            onChange={(schedule) => onChange({ ...trigger, schedule })}
          />
        ) : (
          <Select
            aria-label="GitHub event"
            options={events}
            value={trigger.event}
            onValueChange={(id) => {
              const choice = events.find((option) => option.id === id);
              if (choice) onChange({ ...trigger, event: choice.id });
            }}
          />
        )}
      </div>
      {trigger.kind === "github" && (
        <div className="flex flex-wrap items-start gap-3">
          {trigger.event === "github.issue-label" && (
            <TextField
              label="Labels"
              size="sm"
              isRequired
              validate={(labels) =>
                validateLabels(draftLabels({ ...trigger, labels }))
              }
              placeholder={"Comma-separated (\\, for a literal comma)"}
              className="w-48.5"
              value={trigger.labels}
              onChange={(labels) => onChange({ ...trigger, labels })}
            />
          )}
          <TextField
            label="Allowed actors"
            size="sm"
            isRequired
            validate={requireActors}
            placeholder="Comma-separated values"
            className="w-48.5"
            value={trigger.allowedActors}
            onChange={(allowedActors) =>
              onChange({ ...trigger, allowedActors })
            }
          />
        </div>
      )}
    </div>
  );
}
