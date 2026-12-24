import Link from "next/link";
import { UnreadMark, type AccountSession } from "@/entities/session";
import { sessionPath } from "@/shared/lib/session-path";

export function SidebarSessionList({
  sessions,
  activeSessionId,
}: {
  sessions: readonly AccountSession[];
  activeSessionId?: string;
}) {
  if (sessions.length === 0)
    return (
      <p className="px-6 text-caption text-muted-foreground">
        No sessions yet.
      </p>
    );
  return (
    <ul>
      {sessions.map((session) => (
        <SidebarSessionItem
          key={session.id}
          session={session}
          active={session.id === activeSessionId}
        />
      ))}
    </ul>
  );
}

function SidebarSessionItem({
  session,
  active,
}: {
  session: AccountSession;
  active: boolean;
}) {
  return (
    <li className="px-6">
      <Link
        href={sessionPath(session.id, session.project?.id)}
        aria-current={active ? "page" : undefined}
        title={session.title}
        className="flex items-center rounded-sm py-1.5 pr-1.5 pl-3 text-body text-foreground-strong hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-selected"
      >
        <span className="min-w-0 flex-1 truncate">{session.title}</span>
        {/* Reserve the mark's place so titles truncate at the same width. */}
        <span className="-my-px flex size-4.25 shrink-0 items-center justify-center">
          {session.unread && <UnreadMark />}
        </span>
      </Link>
    </li>
  );
}
