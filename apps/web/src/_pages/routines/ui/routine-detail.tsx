"use client";

import { Fragment, useId, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconBrandGithub, IconClock } from "@tabler/icons-react";
import {
  routinesKey,
  scheduleLabel,
  type Routine,
  type RoutineTrigger,
} from "@/entities/routine";
import { pageRoutinesQueryOptions, setRoutineEnabled } from "../api/routines";
import { SessionRow } from "@/entities/session";
import { projectsQueryOptions } from "@/features/select-project";
import { RequestState } from "@/widgets/request-state";
import { requestErrorStatus } from "@/shared/api";
import { Button, Switch } from "@/shared/ui/design-systems";
import { routineSessionsQueryOptions } from "../api/routine-sessions";
import { EditRoutineModal } from "./edit-routine-modal";
import {
  triggerConditions,
  triggerEvent,
  triggerSubject,
} from "../model/routine-summary";

type Props = { projectId: string; routineId: string };

function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2
        id={headingId}
        className="text-section-title font-semibold text-foreground"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function TriggerItem({
  trigger,
  repository,
}: {
  trigger: RoutineTrigger;
  repository?: string;
}) {
  if (trigger.type === "schedule")
    return (
      <li className="flex flex-col p-3">
        <p className="flex items-center gap-3 text-body leading-4 font-medium text-foreground">
          <IconClock
            aria-hidden="true"
            size={20}
            className="shrink-0 text-foreground-strong"
          />
          {scheduleLabel(trigger.schedule)}
        </p>
        <p className="pl-8 text-caption text-muted-foreground">
          タイムゾーン {trigger.schedule.timeZone}
        </p>
      </li>
    );
  return (
    <li className="flex flex-col p-3">
      <p className="flex items-center gap-3 text-body leading-4 font-medium text-foreground">
        <IconBrandGithub
          aria-hidden="true"
          size={20}
          className="shrink-0 text-foreground-strong"
        />
        {repository ? `GitHub ${repository}` : "GitHub"}
      </p>
      <p className="pl-8 text-caption text-muted-foreground">
        {triggerSubject(trigger)} on {triggerEvent(trigger)}
        {triggerConditions(trigger).map((label, index) => (
          <Fragment key={label}>
            {index === 0 ? " " : ", "}
            <code className="font-mono leading-none">{label}</code>
          </Fragment>
        ))}
      </p>
    </li>
  );
}

function RoutineSessions({ projectId, routineId }: Props) {
  const query = useQuery(routineSessionsQueryOptions(projectId, routineId));
  if (query.isPending)
    return (
      <p role="status" className="text-caption text-muted-foreground">
        Loading sessions…
      </p>
    );
  if (query.isError)
    return (
      <RequestState
        status={requestErrorStatus(query.error)}
        missing="Sessions are not available."
        retry={() => void query.refetch()}
      />
    );
  if (query.data.items.length === 0)
    return (
      <p className="text-caption text-muted-foreground">No sessions yet.</p>
    );
  return (
    <div className="divide-y divide-border">
      {query.data.items.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          now={query.dataUpdatedAt}
        />
      ))}
    </div>
  );
}

export function RoutineDetail({ projectId, routineId }: Props) {
  const routines = useQuery(pageRoutinesQueryOptions(projectId));
  const projects = useQuery(projectsQueryOptions());
  const [editing, setEditing] = useState(false);
  const client = useQueryClient();
  const toggle = useMutation({
    mutationFn: ({
      routine,
      enabled,
    }: {
      routine: Routine;
      enabled: boolean;
    }) => setRoutineEnabled(projectId, routine, enabled),
    onSettled: () =>
      client.invalidateQueries({ queryKey: routinesKey(projectId) }),
  });
  if (routines.isPending)
    return (
      <p role="status" className="text-caption text-muted-foreground">
        Loading routine…
      </p>
    );
  if (routines.isError)
    return (
      <RequestState
        status={requestErrorStatus(routines.error)}
        missing="This routine is not available."
        retry={() => void routines.refetch()}
      />
    );
  const routine = routines.data.routines.find(({ id }) => id === routineId);
  if (!routine)
    return (
      <RequestState
        status={404}
        missing="This routine is not available."
        retry={() => void routines.refetch()}
      />
    );
  const repository = projects.data?.find(
    (project) => project.id === projectId,
  )?.repository;
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <h1 className="min-w-0 truncate text-page-title font-semibold text-foreground">
          {routine.name}
        </h1>
        <div className="flex flex-col gap-2">
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Switch
              isSelected={routine.enabled}
              isDisabled={toggle.isPending}
              onChange={(enabled) => toggle.mutate({ routine, enabled })}
            >
              Enabled
            </Switch>
            <div className="flex items-center gap-1.5">
              <Button
                isDisabled={toggle.isPending}
                onPress={() => setEditing(true)}
              >
                Edit
              </Button>
              <Button variant="destructive" isDisabled>
                Delete
              </Button>
            </div>
          </div>
          {toggle.isPending && (
            <p role="status" className="text-caption text-muted-foreground">
              Saving…
            </p>
          )}
          {toggle.isError && (
            <p role="alert" className="max-w-80 text-caption text-destructive">
              {toggle.error.message}
            </p>
          )}
        </div>
      </header>
      <EditRoutineModal
        projectId={projectId}
        routine={routine}
        isOpen={editing}
        onOpenChange={setEditing}
      />
      <Section title="Triggers">
        <ul className="flex w-full max-w-90 flex-col divide-y divide-border">
          {routine.triggers.map((trigger) => (
            <TriggerItem
              key={JSON.stringify(trigger)}
              trigger={trigger}
              repository={repository}
            />
          ))}
        </ul>
      </Section>
      <Section title="Prompt">
        <p className="text-body break-words whitespace-pre-wrap text-muted-foreground">
          {routine.prompt}
        </p>
      </Section>
      <Section title="Recent sessions">
        <RoutineSessions projectId={projectId} routineId={routineId} />
      </Section>
    </div>
  );
}
