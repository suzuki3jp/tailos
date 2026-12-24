"use client";

import Link from "next/link";
import { useProjectSelection } from "@/features/select-project";
import { requestErrorStatus } from "@/shared/api";
import { RequestState } from "@/widgets/request-state";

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
  if (selection.projects.length > 0) return null;
  return (
    <p className="text-caption text-muted-foreground">
      No projects yet.{" "}
      <Link href="/projects" className="underline">
        Manage projects
      </Link>
    </p>
  );
}
