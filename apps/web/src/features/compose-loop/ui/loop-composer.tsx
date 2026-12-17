"use client";

import { useId, useState, type ReactNode } from "react";
import { IconSend } from "@tabler/icons-react";
import type { AgentEngine } from "@tailos/core/models";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/shared/ui/design-systems";
import { ModelEffortSelect } from "./model-effort-select";
import type { ModelEffort, ModelSelection } from "../model/model-effort";

export type LoopMessage = ModelEffort & { message: string };

export function LoopComposer({
  mode,
  projectSelect,
  message,
  onMessageChange,
  onSubmit,
  pending = false,
  disabled = false,
  status,
  engine,
  previousSelection,
}: {
  mode: "home" | "session";
  projectSelect?: ReactNode;
  message: string;
  onMessageChange: (message: string) => void;
  /** Sends the message; without it the composer cannot send. */
  onSubmit?: (input: LoopMessage) => void;
  pending?: boolean;
  /** Blocks sending, e.g. while no project is selected. */
  disabled?: boolean;
  /** Feedback about the last send, shown below the input. */
  status?: ReactNode;
  /** The only Model Provider offered, such as a Session's own. */
  engine?: AgentEngine;
  previousSelection?: { model: string | null; effort: string | null };
}) {
  // Until a choice is made, the API decides: the default on Home, and the
  // latest Turn's settings in a Session.
  const [chosen, setChosen] = useState<ModelSelection>();
  const statusId = useId();
  const home = mode === "home";
  const canSend = !!onSubmit && !disabled && !pending;
  return (
    <form
      aria-busy={pending || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        const text = message.trim();
        if (!canSend || !text) return;
        onSubmit({ message: text, ...chosen });
      }}
    >
      <InputGroup className="min-h-35 justify-between rounded-lg bg-background">
        <InputGroupTextarea
          aria-label={home ? "Describe your loop" : "Message"}
          aria-describedby={status ? statusId : undefined}
          placeholder="Start loooooping..."
          value={message}
          onChange={(event) => onMessageChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.defaultPrevented ||
              event.key !== "Enter" ||
              event.shiftKey ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.nativeEvent.isComposing ||
              // Safari can report isComposing as false when Enter confirms IME input.
              event.nativeEvent.keyCode === 229
            ) {
              return;
            }
            event.preventDefault();
            if (canSend && !event.repeat) {
              event.currentTarget.form?.requestSubmit();
            }
          }}
          readOnly={pending}
          required
          rows={3}
          className="min-h-0 px-3 pt-3 pb-2 text-body md:text-body"
        />
        <InputGroupAddon
          align="block-end"
          className="flex-wrap justify-end px-3 pt-0 pb-3"
        >
          {home && <div className="mr-auto">{projectSelect}</div>}
          <div className="flex min-w-0 items-center gap-2.5">
            <ModelEffortSelect
              value={
                chosen ?? {
                  engine: engine ?? "codex",
                  model: previousSelection?.model ?? undefined,
                  effort: previousSelection?.effort ?? undefined,
                }
              }
              onValueChange={setChosen}
              disabled={pending}
              engine={engine}
            />
            <InputGroupButton
              type="submit"
              isDisabled={!canSend}
              aria-label={home ? "Start loop" : "Send message"}
              className="h-5.5 w-9 rounded-md px-2 py-0 text-muted-foreground"
            >
              <IconSend aria-hidden="true" className="size-5 shrink-0" />
            </InputGroupButton>
          </div>
        </InputGroupAddon>
      </InputGroup>
      {status && (
        <div
          role="status"
          id={statusId}
          className="mt-3 text-sm text-muted-foreground"
        >
          {status}
        </div>
      )}
    </form>
  );
}
