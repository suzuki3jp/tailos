import { infiniteQueryOptions } from "@tanstack/react-query";
import { api } from "@/shared/api";

/** The sidebar shows, and adds on See more, this many of a Project's Sessions. */
export const PROJECT_SESSIONS_LIMIT = 5;

export const projectSessionsKey = ["sessions", "project-list"];

export class ProjectSessionsError extends Error {
  constructor(public readonly status: number) {
    super(`Request failed (${status})`);
  }
}

/** The Project's Sessions in the sidebar, most recently updated first. */
export function projectSessionsQueryOptions(projectId: string, client = api) {
  return infiniteQueryOptions({
    queryKey: [...projectSessionsKey, projectId],
    refetchOnMount: false,
    retryOnMount: false,
    initialPageParam: "",
    queryFn: async ({ signal, pageParam }) => {
      const response = await client.projects[":projectId"].sessions.$get(
        {
          param: { projectId },
          query: {
            limit: String(PROJECT_SESSIONS_LIMIT),
            cursor: pageParam || undefined,
            excludeRoutine: "true",
          },
        },
        { init: { signal } },
      );
      if (!response.ok) throw new ProjectSessionsError(response.status);
      const page = await response.json();
      if (!("items" in page)) throw new Error("Invalid sessions response");
      return page;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
