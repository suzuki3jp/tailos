import { PageShell } from "@/widgets/page-shell";
import { SessionUnavailable } from "./session-unavailable";

/** Shown when the Session, and so its Project, could not be read. */
export function SessionUnavailablePage({ status }: { status?: number }) {
  return (
    <PageShell fixedHeight activePage="sessions" projectControl={null}>
      <main className="mx-auto w-full max-w-172 p-6" aria-label="Session">
        <SessionUnavailable status={status} />
      </main>
    </PageShell>
  );
}
