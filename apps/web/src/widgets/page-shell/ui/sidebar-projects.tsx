"use client";

import Link from "next/link";
import { useEffect, useId } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { IconPlus } from "@tabler/icons-react";
import {
  projectSessionsQueryOptions,
  uniqueSessions,
} from "@/entities/session";
import {
  projectsQueryOptions,
  type SelectableProject,
} from "@/features/select-project";
import { requestErrorStatus } from "@/shared/api";
import { cn } from "@/shared/lib/cn";
import { newSessionPath } from "@/shared/lib/session-path";
import { Button, iconButtonVariants } from "@/shared/ui/design-systems";
import {
  pagesAfterSeeMore,
  readsMorePages,
  retrySessions,
  shownPagesQueryOptions,
} from "../model/project-sessions";
import { SidebarRetry } from "./sidebar-retry";
import { SidebarSessionList } from "./sidebar-session-list";

/** Every Project with its own Sessions and a way to start another one. */
export function SidebarProjects({
  activeSessionId,
}: {
  activeSessionId?: string;
}) {
  const query = useQuery(projectsQueryOptions());
  // Signed-out visitors leave for sign-in, where a retry would not help.
  if (requestErrorStatus(query.error) === 401) return null;
  return (
    <>
      {query.data?.map((project) => (
        <SidebarProject
          key={project.id}
          project={project}
          activeSessionId={activeSessionId}
        />
      ))}
      {query.isError && (
        <div className="mt-6">
          <SidebarRetry
            message="Projects could not be loaded."
            label="Retry projects"
            query={query}
          />
        </div>
      )}
    </>
  );
}

function SidebarProject({
  project,
  activeSessionId,
}: {
  project: SelectableProject;
  activeSessionId?: string;
}) {
  const headingId = useId();
  const cache = useQueryClient();
  const query = useInfiniteQuery(projectSessionsQueryOptions(project.id));
  const shown = shownPagesQueryOptions(project.id);
  const { data: shownPages } = useQuery(shown);
  const readsMore = readsMorePages(query, shownPages);
  const { fetchNextPage } = query;
  useEffect(() => {
    if (readsMore) void fetchNextPage();
  }, [readsMore, fetchNextPage]);
  return (
    <section aria-labelledby={headingId} className="mt-6 flex flex-col gap-1.5">
      <div className="group/project flex items-center justify-between gap-2 px-6">
        <h2
          id={headingId}
          title={project.name}
          className="min-w-0 truncate text-body font-normal text-foreground-strong"
        >
          {project.name}
        </h2>
        {/* Kept in the tab order while hidden, and shown where nothing hovers. */}
        <Link
          href={newSessionPath(project.id)}
          aria-label={`New session in ${project.name}`}
          className={cn(
            iconButtonVariants({ size: "mini" }),
            "opacity-0 group-hover/project:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
          )}
        >
          <IconPlus aria-hidden="true" />
        </Link>
      </div>
      {query.data && (
        <SidebarSessionList
          sessions={uniqueSessions(query.data.pages, Infinity)}
          activeSessionId={activeSessionId}
        />
      )}
      {query.isError && (
        <SidebarRetry
          message="Sessions could not be loaded."
          label={`Retry sessions in ${project.name}`}
          query={{
            isFetching: query.isFetching,
            refetch: retrySessions(query),
          }}
        />
      )}
      {query.hasNextPage && !query.isFetchNextPageError && (
        // Closer to the list than the section's gap, as part of it.
        <div className="-mt-1.5 px-6">
          <Button
            variant="ghost"
            aria-label={`See more sessions in ${project.name}`}
            isDisabled={query.isFetching}
            onPress={() =>
              cache.setQueryData(
                shown.queryKey,
                pagesAfterSeeMore(query, shownPages),
              )
            }
            className="h-auto w-full justify-start rounded-sm border-0 py-0.5 pr-1.5 pl-3 text-caption font-normal text-muted-foreground"
          >
            See more
          </Button>
        </div>
      )}
    </section>
  );
}
