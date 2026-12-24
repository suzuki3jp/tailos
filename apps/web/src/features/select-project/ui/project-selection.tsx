"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { projectsQueryOptions } from "../api/queries";
import type { ProjectSelection } from "../model/project-selection";

const ProjectContext = createContext<{
  selection: ProjectSelection;
  error: Error | null;
  retry: () => void;
} | null>(null);

type ControlledProps = {
  children: ReactNode;
  selectedId: string | null;
  onSelectedIdChange: (id: string | null) => void;
};

/** Keeps the selection while the page is open, starting at the first Project. */
export function ProjectSelectionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <SelectionProvider
      selectedId={selectedId}
      onSelectedIdChange={setSelectedId}
      replaceMissing
    >
      {children}
    </SelectionProvider>
  );
}

/**
 * Takes the selection from its owner, such as the URL. Without an ID the first
 * Project is selected. An ID outside the list selects nothing, so that a
 * message never goes to a Project other than the one asked for.
 */
export function ControlledProjectSelectionProvider(props: ControlledProps) {
  return <SelectionProvider {...props} />;
}

function SelectionProvider({
  children,
  selectedId,
  onSelectedIdChange,
  replaceMissing = false,
}: ControlledProps & {
  /** Selects the first Project when the selected one leaves the list. */
  replaceMissing?: boolean;
}) {
  const query = useQuery(projectsQueryOptions());
  const projects = query.isError ? [] : (query.data ?? []);
  const selected =
    projects.find((project) => project.id === selectedId) ??
    (selectedId === null || replaceMissing ? projects[0] : undefined);
  const selection = {
    projects,
    value: selected?.id ?? null,
    onValueChange: onSelectedIdChange,
    disabled: query.isError || projects.length === 0,
  };
  return (
    <ProjectContext
      value={{
        selection,
        error: query.error,
        retry: () => void query.refetch(),
      }}
    >
      {children}
    </ProjectContext>
  );
}

export function useProjectSelection() {
  const context = useContext(ProjectContext);
  if (!context) throw new Error("Project selection requires its provider");
  return context;
}
