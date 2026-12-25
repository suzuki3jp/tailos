"use client";

import { useState } from "react";
import { saveRoutine, type Routine } from "@/entities/routine";
import { Modal } from "@/shared/ui/design-systems";
import {
  isRoutineChanged,
  routineDraft,
  routineSettings,
} from "../model/routine-form";
import { RoutineForm } from "./routine-form";

function EditRoutineForm({
  projectId,
  routine,
  close,
}: {
  projectId: string;
  routine: Routine;
  close: () => void;
}) {
  // The Routine as it was when the modal opened. The list can be read again
  // meanwhile; saving with its revision lets the API refuse to overwrite a
  // change made elsewhere.
  const [base] = useState(routine);
  return (
    <RoutineForm
      projectId={projectId}
      initial={routineDraft(base)}
      isChanged={(draft) => isRoutineChanged(base, draft)}
      save={(draft) =>
        saveRoutine(projectId, routineSettings(base, draft), base)
      }
      submitLabel="Save changes"
      close={close}
    />
  );
}

/** Edits a Routine's name, instructions, model and Triggers. */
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
