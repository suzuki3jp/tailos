"use client";

import { useState } from "react";
import { saveRoutine } from "@/entities/routine";
import { Button, Modal } from "@/shared/ui/design-systems";
import {
  emptyRoutineDraft,
  isDraftChanged,
  routineSettings,
} from "../model/routine-form";
import { RoutineForm } from "./routine-form";

function NewRoutineForm({
  projectId,
  close,
}: {
  projectId: string;
  close: () => void;
}) {
  const [initial] = useState(emptyRoutineDraft);
  return (
    <RoutineForm
      projectId={projectId}
      initial={initial}
      isChanged={(draft) => isDraftChanged(initial, draft)}
      // Enabled from the start: neither this form nor the detail page can
      // enable a Routine.
      save={(draft) =>
        saveRoutine(projectId, routineSettings({ enabled: true }, draft))
      }
      submitLabel="Create routine"
      close={close}
    />
  );
}

/** Adds a Routine to the Project, from the same form as editing one. */
function NewRoutineModal({
  projectId,
  isOpen,
  onOpenChange,
}: {
  projectId: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  return (
    <Modal title="New routine" isOpen={isOpen} onOpenChange={onOpenChange}>
      {({ close }) => <NewRoutineForm projectId={projectId} close={close} />}
    </Modal>
  );
}

/** The button that opens the modal to add a Routine. */
export function NewRoutineButton({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onPress={() => setOpen(true)}>New</Button>
      <NewRoutineModal
        projectId={projectId}
        isOpen={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
