import { queryOptions } from "@tanstack/react-query";

/**
 * How many pages of a Project's Sessions See more asked the sidebar to show.
 * Only the browser's cache holds it, so it outlasts moving to another screen
 * and the lists' updates, but not a reload. It sits outside the Session lists'
 * keys, so neither their invalidation nor a screen's hydration replaces it.
 */
export function shownPagesQueryOptions(projectId: string) {
  return queryOptions({
    queryKey: ["sidebar", "project-sessions", projectId, "shown-pages"],
    queryFn: () => 1,
    initialData: 1,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

type PagedQuery = {
  data?: { pages: readonly unknown[] };
  hasNextPage: boolean;
  isFetching: boolean;
  isError: boolean;
};

/**
 * Whether to read the next page to reach what See more asked for. An update
 * cancelling See more, or a screen's first page filling a cache that dropped
 * the list, leaves fewer pages than that; reading waits for any other read to
 * finish so it never cancels one, and stops on a failure until the retry.
 */
export function readsMorePages(query: PagedQuery, shownPages: number) {
  const loaded = query.data?.pages.length ?? 0;
  return (
    loaded > 0 &&
    loaded < shownPages &&
    query.hasNextPage &&
    !query.isFetching &&
    !query.isError
  );
}

/** The pages See more asks for: one more than those shown, never fewer. */
export function pagesAfterSeeMore(query: PagedQuery, shownPages: number) {
  return Math.max(shownPages, (query.data?.pages.length ?? 0) + 1);
}

/**
 * Reads again only what failed: the next page when See more failed, keeping
 * the Sessions already shown, or else the whole list.
 */
export function retrySessions(query: {
  isFetchNextPageError: boolean;
  fetchNextPage: () => Promise<unknown>;
  refetch: () => Promise<unknown>;
}) {
  return query.isFetchNextPageError ? query.fetchNextPage : query.refetch;
}
