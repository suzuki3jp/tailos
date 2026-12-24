"use client";

import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { routinesKey } from "@/entities/routine";
import { ModelEffortSelect } from "@/features/compose-loop";
import {
  Button,
  IconButton,
  TextArea,
  TextField,
} from "@/shared/ui/design-systems";
import {
  emptyTriggerDraft,
  maxTriggers,
  requireText,
  type RoutineDraft,
} from "../model/routine-form";
import { TriggerFields } from "./trigger-fields";

const headingClassName = "text-item-title font-semibold text-foreground-strong";

/**
 * Checks a field that shows an error again as it is typed in. By default the
 * error goes away when the field loses focus: pressing the submit button then
 * shrinks the modal, moving the button away before the press ends.
 */
function recheckInvalidField({ target }: FormEvent<HTMLFormElement>) {
  if (
    (target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement) &&
    target.getAttribute("aria-invalid") === "true"
  )
    target.dispatchEvent(new Event("change"));
}

/**
 * The fields of a Routine, as the modals that add and edit one show them.
 * Saving reads the Project's Routines again, then closes the modal.
 */
export function RoutineForm({
  projectId,
  initial,
  isChanged,
  save: saveDraft,
  submitLabel,
  close,
}: {
  projectId: string;
  /** What the form opens with. Later values are ignored. */
  initial: RoutineDraft;
  /** Whether there is anything to save. */
  isChanged: (draft: RoutineDraft) => boolean;
  save: (draft: RoutineDraft) => Promise<void>;
  submitLabel: string;
  close: () => void;
}) {
  const client = useQueryClient();
  const triggersId = useId();
  const [draft, setDraft] = useState(initial);
  const save = useMutation({
    mutationFn: () => saveDraft(draft),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: routinesKey(projectId) });
      close();
    },
  });
  const changed = isChanged(draft);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changed && !save.isPending) save.mutate();
  }

  return (
    <form
      onSubmit={submit}
      onInput={recheckInvalidField}
      className="flex flex-col gap-6"
    >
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
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h3 id={triggersId} className={headingClassName}>
            Triggers
          </h3>
          <IconButton
            aria-label="Add trigger"
            size="sm"
            isDisabled={draft.triggers.length >= maxTriggers}
            onPress={() =>
              setDraft({
                ...draft,
                triggers: [...draft.triggers, emptyTriggerDraft()],
              })
            }
          >
            <IconPlus aria-hidden="true" />
          </IconButton>
        </div>
        <ul className="flex flex-col divide-y divide-border">
          {draft.triggers.map((trigger, index) => (
            <li
              key={trigger.id}
              className="flex items-start justify-between gap-3 py-4.5 first:pt-0 last:pb-0"
            >
              <div role="group" aria-label={`Trigger ${index + 1}`}>
                <TriggerFields
                  trigger={trigger}
                  onChange={(next) =>
                    setDraft({
                      ...draft,
                      triggers: draft.triggers.map((item) =>
                        item.id === trigger.id ? next : item,
                      ),
                    })
                  }
                />
              </div>
              {draft.triggers.length > 1 && (
                <IconButton
                  aria-label={`Remove trigger ${index + 1}`}
                  size="sm"
                  onPress={() =>
                    setDraft({
                      ...draft,
                      triggers: draft.triggers.filter(
                        (item) => item.id !== trigger.id,
                      ),
                    })
                  }
                >
                  <IconTrash aria-hidden="true" />
                </IconButton>
              )}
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
          {save.isPending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
