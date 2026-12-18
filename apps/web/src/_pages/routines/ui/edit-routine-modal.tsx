"use client";

import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { routinesKey, saveRoutine, type Routine } from "@/entities/routine";
import { ModelEffortSelect } from "@/features/compose-loop";
import { cn } from "@/shared/lib/cn";
import { Button, Modal, TextArea, TextField } from "@/shared/ui/design-systems";
import {
  isRoutineChanged,
  requireText,
  routineDraft,
  routineSettings,
  type RoutineDraft,
} from "../model/routine-form";
import { TriggerFields } from "./trigger-fields";

const headingClassName = "text-item-title font-semibold text-foreground-strong";

function EditRoutineForm({
  projectId,
  routine,
  close,
}: {
  projectId: string;
  routine: Routine;
  close: () => void;
}) {
  const client = useQueryClient();
  const triggersId = useId();
  // The Routine as it was when the modal opened. The list can be read again
  // meanwhile; saving with its revision lets the API refuse to overwrite a
  // change made elsewhere.
  const [base] = useState(routine);
  const [draft, setDraft] = useState<RoutineDraft>(() => routineDraft(base));
  const save = useMutation({
    mutationFn: () =>
      saveRoutine(projectId, routineSettings(base, draft), base),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: routinesKey(projectId) });
      close();
    },
  });
  const changed = isRoutineChanged(base, draft);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changed && !save.isPending) save.mutate();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <TextField
        label="Name"
        labelClassName={headingClassName}
        className="gap-1.5"
        isRequired
        maxLength={100}
        validate={requireText("Enter a name.")}
        value={draft.name}
        onChange={(name) => setDraft({ ...draft, name })}
      />
      <div className="flex flex-col gap-1.5">
        <TextArea
          label="Instructions"
          labelClassName={headingClassName}
          className="gap-1.5"
          textAreaClassName="min-h-28"
          isRequired
          maxLength={4000}
          value={draft.prompt}
          onChange={(prompt) => setDraft({ ...draft, prompt })}
        />
        <div className="flex justify-end">
          <ModelEffortSelect
            placement="bottom end"
            value={draft}
            onValueChange={({ engine, model, effort }) =>
              // A new provider starts from its default effort.
              setDraft({
                ...draft,
                engine,
                model,
                effort: engine === draft.engine ? effort : undefined,
              })
            }
          />
        </div>
      </div>
      <section aria-labelledby={triggersId} className="flex flex-col gap-1.5">
        <h3
          id={triggersId}
          className={cn("flex min-h-8 items-center", headingClassName)}
        >
          Trigger
        </h3>
        <ul className="flex flex-col divide-y divide-border">
          {draft.triggers.map((trigger, index) => (
            <li key={index} className="py-4.5 first:pt-0 last:pb-0">
              <TriggerFields
                trigger={trigger}
                onChange={(next) =>
                  setDraft({
                    ...draft,
                    triggers: draft.triggers.map((item, i) =>
                      i === index ? next : item,
                    ),
                  })
                }
              />
            </li>
          ))}
        </ul>
      </section>
      {save.isError && (
        <p role="alert" className="text-caption text-destructive">
          {save.error.message}
        </p>
      )}
      <div className="flex items-center justify-end gap-3 p-2.5">
        <Button variant="secondary" onPress={close}>
          Cancel
        </Button>
        <Button type="submit" isDisabled={!changed || save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

/** Edits a Routine's name, instructions, model and Trigger. */
export function EditRoutineModal({
  projectId,
  routine,
  isOpen,
  onOpenChange,
}: {
  projectId: string;
  routine: Routine;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  return (
    <Modal title="Edit routine" isOpen={isOpen} onOpenChange={onOpenChange}>
      {({ close }) => (
        <EditRoutineForm
          projectId={projectId}
          routine={routine}
          close={close}
        />
      )}
    </Modal>
  );
}
