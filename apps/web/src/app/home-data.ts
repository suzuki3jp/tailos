import { accountSessionsQueryOptions } from "@/entities/session";
import { QueryClient } from "@tanstack/react-query";
import {
  createServerApi,
  dehydrateApiQueries,
} from "@/shared/api/index.server";
import { prefetchSidebar } from "@/widgets/page-shell/index.server";

// Each invocation belongs to one request; neither cookies nor cache are shared.
export async function prefetchNavigation(
  cookieHeader: string,
  includeHomeSessions = false,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const deadline = new AbortController();
  const timer = setTimeout(
    () =>
      deadline.abort(
        new DOMException("Home prefetch timed out", "TimeoutError"),
      ),
    10_000,
  );
  try {
    const api = createServerApi(cookieHeader, deadline.signal);
    await Promise.all([
      prefetchSidebar(client, api),
      includeHomeSessions
        ? client.prefetchInfiniteQuery(accountSessionsQueryOptions(api))
        : undefined,
    ]);
    return dehydrateApiQueries(client, {
      name: "HomeRequestError",
      message: "Data could not be loaded.",
    });
  } finally {
    clearTimeout(timer);
    client.clear();
  }
}
