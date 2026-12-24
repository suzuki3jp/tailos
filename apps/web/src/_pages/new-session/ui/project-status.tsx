"use client";

import Link from "next/link";
import { useProjectSelection } from "@/features/select-project";
import { requestErrorStatus } from "@/shared/api";
import { RequestState } from "@/widgets/request-state";

/** Explains why no Project is selected, when none is. */
export function ProjectStatus() {
  const { selection, error, retry } = useProjectSelection();
  if (error)
    return (
      <div lang="ja">
        <RequestState
          status={requestErrorStatus(error)}
          missing="データが見つかりません。"
          retry={retry}
        />
      </div>
    );
  if (selection.value) return null;
  return (
    <p role="status" className="text-caption text-muted-foreground">
      {selection.projects.length === 0 ? (
        <>
          No projects yet.{" "}
          <Link href="/projects" className="underline">
            Manage projects
          </Link>
        </>
      ) : (
        "This project is not available. Select another project."
      )}
    </p>
  );
}
