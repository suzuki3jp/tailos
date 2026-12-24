import { QueryClient } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { accountSessionsQueryOptions } from "./account-sessions";
import { invalidateSessionLists } from "./invalidate-session-lists";
import { projectSessionsQueryOptions } from "./project-sessions";

vi.mock("next/link", () => ({ default: () => null }));

test.each([
  { projectId: "p1", stale: { account: true, p1: true, p2: false } },
  { projectId: undefined, stale: { account: true, p1: true, p2: true } },
])(
  "marks the account's list and the changed Project's as stale ($projectId)",
  async ({ projectId, stale }) => {
    const cache = new QueryClient();
    const keys = {
      account: accountSessionsQueryOptions().queryKey,
      p1: projectSessionsQueryOptions("p1").queryKey,
      p2: projectSessionsQueryOptions("p2").queryKey,
    };
    // A Session's own page uses a neighbouring key and refreshes itself.
    const detail = ["sessions", "s1"];
    for (const key of [...Object.values(keys), detail])
      cache.setQueryData<unknown>(key, null);
    try {
      await invalidateSessionLists(cache, projectId);
      const invalidated = (key: readonly unknown[]) =>
        cache.getQueryState(key)?.isInvalidated;
      expect({
        account: invalidated(keys.account),
        p1: invalidated(keys.p1),
        p2: invalidated(keys.p2),
      }).toEqual(stale);
      expect(invalidated(detail)).toBe(false);
    } finally {
      cache.clear();
    }
  },
);
