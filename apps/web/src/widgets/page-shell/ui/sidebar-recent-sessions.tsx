"use client";

import { useId } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  sidebarSessionsQueryOptions,
  uniqueSessions,
  RECENT_SESSIONS_LIMIT,
} from "@/entities/session";
import { requestErrorStatus } from "@/shared/api";
import { SidebarRetry } from "./sidebar-retry";
import { SidebarSessionList } from "./sidebar-session-list";

export function SidebarRecentSessions({
  activeSessionId,
}: {
  activeSessionId?: string;
}) {
  const headingId = useId();
  const query = useInfiniteQuery(sidebarSessionsQueryOptions());
  // Signed-out visitors leave for sign-in, where a retry would not help.
  if (requestErrorStatus(query.error) === 401 || query.isPending) return null;
  return (
    <section aria-labelledby={headingId} className="mt-6 flex flex-col gap-1.5">
      <h2
        id={headingId}
        className="px-6 text-body font-normal text-foreground-strong"
      >
        Recent Sessions
      </h2>
      {query.data && (
        <SidebarSessionList
          sessions={uniqueSessions(query.data.pages, RECENT_SESSIONS_LIMIT)}
          activeSessionId={activeSessionId}
        />
      )}
      {query.isError && (
        <SidebarRetry
          message="Sessions could not be loaded."
          label="Retry sessions"
          query={query}
        />
      )}
    </section>
  );
}
