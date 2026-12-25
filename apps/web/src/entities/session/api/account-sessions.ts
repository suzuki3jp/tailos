import { infiniteQueryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api } from "@/shared/api";

export type AccountSession = InferResponseType<
  typeof api.sessions.$get,
  200
>["items"][number];

export class AccountSessionsError extends Error {
  constructor(public readonly status: number) {
    super(`Request failed (${status})`);
  }
}

/** The account sidebar lists Sessions created outside Routines. */
export function sidebarSessionsQueryOptions(client = api) {
  return accountSessionsQueryOptions(client, true);
}

/** The account's Sessions, most recently updated first. */
export function accountSessionsQueryOptions(
  client = api,
  excludeRoutine = false,
) {
  return infiniteQueryOptions({
    queryKey: excludeRoutine
      ? ["sessions", "account-list", "exclude-routine"]
      : ["sessions", "account-list"],
    refetchOnMount: false,
    retryOnMount: false,
    initialPageParam: "",
    queryFn: async ({ signal, pageParam }) => {
      const response = await client.sessions.$get(
        {
          query: {
            cursor: pageParam || undefined,
            excludeRoutine: excludeRoutine ? "true" : undefined,
          },
        },
        { init: { signal } },
      );
      if (!response.ok) throw new AccountSessionsError(response.status);
      const page = await response.json();
      if (!("items" in page)) throw new Error("Invalid sessions response");
      return page;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
