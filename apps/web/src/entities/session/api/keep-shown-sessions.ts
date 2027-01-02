import {
  hashKey,
  type DehydratedState,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { projectSessionsKey } from "./project-sessions";

/**
 * Takes the Projects' Sessions that the browser already shows more pages of out
 * of a screen's state. Its server reads only the first page, and hydrating that
 * would drop the rest from the sidebar until they are read one by one.
 * `outdated` names those the server read later than the browser did, which
 * {@link refreshShownSessions} reads again.
 */
export function keepShownSessions(cache: QueryClient, state: DehydratedState) {
  const outdated: string[] = [];
  const queries = state.queries.filter((query) => {
    if (!isProjectSessions(query.queryKey)) return true;
    const shown = cache.getQueryCache().get(query.queryHash)?.state;
    if (pageCount(shown?.data) <= pageCount(query.state.data)) return true;
    if (shown && query.state.dataUpdatedAt > shown.dataUpdatedAt)
      outdated.push(query.queryHash);
    return false;
  });
  return { state: { ...state, queries }, outdated };
}

/**
 * Reads every page of the lists again, showing them at once when all are read.
 * Includes lists no sidebar shows now, since mounting one does not read them.
 */
export function refreshShownSessions(cache: QueryClient, outdated: string[]) {
  if (outdated.length === 0) return Promise.resolve();
  return cache.invalidateQueries({
    predicate: (query) => outdated.includes(query.queryHash),
    refetchType: "all",
  });
}

function isProjectSessions(key: readonly unknown[]) {
  return (
    hashKey(key.slice(0, projectSessionsKey.length)) ===
    hashKey(projectSessionsKey)
  );
}

function pageCount(data: unknown) {
  return (data as InfiniteData<unknown> | undefined)?.pages.length ?? 0;
}
