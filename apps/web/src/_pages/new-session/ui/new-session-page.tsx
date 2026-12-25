import { SelectedProjectPageShell } from "@/widgets/page-shell";
import { StartSessionComposer } from "@/widgets/start-session";
import { NewSessionHeading } from "./new-session-heading";
import { ProjectSearchParam } from "./project-search-param";
import { ProjectStatus } from "./project-status";

export function NewSessionPage() {
  return (
    <ProjectSearchParam>
      <SelectedProjectPageShell>
        <main className="mx-auto flex w-full max-w-172 flex-1 flex-col items-center justify-center gap-6 px-6 pt-12">
          <NewSessionHeading />
          <div className="flex w-full flex-col gap-3">
            <ProjectStatus />
            <StartSessionComposer autoFocus />
          </div>
        </main>
      </SelectedProjectPageShell>
    </ProjectSearchParam>
  );
}
