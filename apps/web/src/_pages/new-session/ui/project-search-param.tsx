"use client";

import type { ReactNode } from "react";
import { parseAsString, useQueryState } from "nuqs";
import { ControlledProjectSelectionProvider } from "@/features/select-project";

/** Selects the Project named by `?project=`, and writes a new choice there. */
export function ProjectSearchParam({ children }: { children: ReactNode }) {
  const [projectId, setProjectId] = useQueryState("project", parseAsString);
  return (
    <ControlledProjectSelectionProvider
      selectedId={projectId}
      onSelectedIdChange={(id) => void setProjectId(id)}
    >
      {children}
    </ControlledProjectSelectionProvider>
  );
}
