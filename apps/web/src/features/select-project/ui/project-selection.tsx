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

/** Keeps the selection while the page is open. */
export function ProjectSelectionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <ControlledProjectSelectionProvider
      selectedId={selectedId}
      onSelectedIdChange={setSelectedId}
    >
      {children}
    </ControlledProjectSelectionProvider>
  );
}

/**
 * Takes the selection from its owner, such as the URL. Without an ID, or with
 * one outside the list, the first Project is selected.
 */
export function ControlledProjectSelectionProvider({
  children,
  selectedId,
  onSelectedIdChange,
}: {
  children: ReactNode;
  selectedId: string | null;
  onSelectedIdChange: (id: string | null) => void;
}) {
  const query = useQuery(projectsQueryOptions());
  const projects = query.isError ? [] : (query.data ?? []);
  const selection = {
    projects,
    value:
      projects.find((project) => project.id === selectedId)?.id ??
      projects[0]?.id ??
      null,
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
