import { QueryClient } from "@tanstack/react-query";
import {
  createServerApi,
  dehydrateApiQueries,
} from "@/shared/api/index.server";
import { prefetchSidebar } from "@/widgets/page-shell/index.server";
import { sessionQueryOptions, projectSessionQueryOptions } from "./api/queries";

type PrefetchedSession =
  | { found: true; projectId: string | null }
  | { found: false; status?: number };

/** Reads the Session by its ID alone; the response tells which Project it is in. */
export async function prefetchSession(cookie: string, sessionId: string) {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  try {
    const api = createServerApi(cookie);
    const options = sessionQueryOptions(sessionId, api);
    const [response] = await Promise.all([
      // A failed request is shown on the page instead of failing the render.
      cache.fetchQuery(options).catch(() => ({ error: undefined })),
      prefetchSidebar(cache, api),
    ]);
    let session: PrefetchedSession;
    if ("error" in response) {
      session = { found: false, status: response.error };
      cache.removeQueries({ queryKey: options.queryKey, exact: true });
    } else {
      const { projectName, ...detail } = response;
      const { projectId } = detail.session;
      session = { found: true, projectId };
      if (projectId !== null) {
        // Seed the same query used by the live conversation without fetching twice.
        cache.setQueryData(
          projectSessionQueryOptions(projectId, sessionId).queryKey,
          { detail, projectName },
        );
        cache.removeQueries({ queryKey: options.queryKey, exact: true });
      }
    }
    return {
      session,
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
