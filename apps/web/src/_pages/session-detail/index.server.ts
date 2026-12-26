import { QueryClient } from "@tanstack/react-query";
import {
  createServerApi,
  dehydrateApiQueries,
} from "@/shared/api/index.server";
import { prefetchSidebar } from "@/widgets/page-shell/index.server";
import { projectsQueryOptions } from "@/features/select-project";
import { sessionQueryOptions, projectSessionQueryOptions } from "./api/queries";

export async function prefetchProjectSession(
  cookie: string,
  sessionId: string,
) {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  try {
    const api = createServerApi(cookie);
    const options = sessionQueryOptions(sessionId, api);
    const [, detail] = await Promise.all([
      prefetchSidebar(cache, api),
      cache.fetchQuery(options),
    ]);
    const projectId = "session" in detail ? detail.session.projectId : null;
    if (projectId && "session" in detail) {
      // Seed the same query used by the live conversation without fetching twice.
      const projects = cache.getQueryData(projectsQueryOptions(api).queryKey);
      const projectName =
        projects?.find((project) => project.id === projectId)?.name ?? null;
      cache.setQueryData(
        projectSessionQueryOptions(projectId, sessionId).queryKey,
        { detail, projectName },
      );
      cache.removeQueries({ queryKey: options.queryKey, exact: true });
    }
    return {
      projectId,
      state: dehydrateApiQueries(cache, {
        name: "SessionRequestError",
        message: "Session data could not be loaded.",
        missingStatus: null,
      }),
    };
  } finally {
    cache.clear();
  }
}
