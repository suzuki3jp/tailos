import type { QueryClient } from "@tanstack/react-query";
import { accountSessionsQueryOptions } from "./account-sessions";
import {
  projectSessionsKey,
  projectSessionsQueryOptions,
} from "./project-sessions";

/**
 * Marks the lists a changed Session appears in as stale: the account's and its
 * Project's, or every Project's when the caller does not know which it is.
 */
export async function invalidateSessionLists(
  cache: QueryClient,
  projectId?: string,
  refetchType: "active" | "all" = "active",
) {
  await Promise.all([
    cache.invalidateQueries({
      queryKey: accountSessionsQueryOptions().queryKey,
      refetchType,
    }),
    cache.invalidateQueries({
      queryKey: projectId
        ? projectSessionsQueryOptions(projectId).queryKey
        : projectSessionsKey,
      refetchType,
    }),
  ]);
}
