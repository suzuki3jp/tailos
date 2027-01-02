import {
  dehydrate,
  hydrate,
  InfiniteQueryObserver,
  QueryClient,
} from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import {
  invalidateSessionLists,
  projectSessionsQueryOptions,
  type AccountSession,
} from "@/entities/session";
import {
  pagesAfterSeeMore,
  readsMorePages,
  retrySessions,
} from "./project-sessions";

// The Session entity also exports its row, which links with next/link.
vi.mock("next/link", () => ({ default: () => null }));

afterEach(() => vi.unstubAllGlobals());

function session(id: string): AccountSession {
  return {
    id,
    title: id,
    createdAt: 1_600_000_000_000,
    updatedAt: 1_700_000_000_000,
    unread: false,
    trigger: null,
    latestRun: null,
    project: { id: "p1" },
  };
}

/**
 * Answers p1's first page with a new cursor each time, and the next page as
 * `next` says: at once, never until aborted, or with HTTP 503.
 */
function stubSessions(next: () => "answer" | "hold" | "fail") {
  let firstPages = 0;
  const cursors: (string | null)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const cursor = new URL(String(input)).searchParams.get("cursor");
      cursors.push(cursor);
      if (!cursor) {
        firstPages += 1;
        return Response.json({
          items: [1, 2, 3, 4, 5].map((n) => session(`s${n}`)),
          nextCursor: `c${firstPages}`,
        });
      }
      const answer = next();
      if (answer === "fail") return new Response(null, { status: 503 });
      if (answer === "hold")
        return new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          ),
        );
      return Response.json({ items: [session("s6")], nextCursor: null });
    }),
  );
  return cursors;
}

function observe(client: QueryClient) {
  const observer = new InfiniteQueryObserver(
    client,
    projectSessionsQueryOptions("p1"),
  );
  const unsubscribe = observer.subscribe(() => {});
  return {
    observer,
    result: () => observer.getCurrentResult(),
    [Symbol.dispose]() {
      unsubscribe();
      observer.destroy();
      client.clear();
    },
  };
}

test("reads the pages See more asked for again after another screen's first page replaces them", async () => {
  stubSessions(() => "answer");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  using sessions = observe(client);
  await sessions.observer.fetchNextPage();
  await sessions.observer.fetchNextPage();
  expect(sessions.result().data?.pages).toHaveLength(2);

  // The next screen's server reads only the first page, and it is newer.
  const server = new QueryClient();
  await server.prefetchInfiniteQuery(projectSessionsQueryOptions("p1"));
  hydrate(client, dehydrate(server));
  server.clear();
  expect(sessions.result().data?.pages).toHaveLength(1);

  expect(readsMorePages(sessions.result(), 2)).toBe(true);
  await sessions.observer.fetchNextPage();
  expect(sessions.result().data?.pages).toHaveLength(2);
  expect(readsMorePages(sessions.result(), 2)).toBe(false);
});

test("resumes See more from the updated first page when a list update cancels it", async () => {
  let hold = true;
  const cursors = stubSessions(() => (hold ? "hold" : "answer"));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  using sessions = observe(client);
  await sessions.observer.fetchNextPage();

  const seeMore = sessions.observer.fetchNextPage();
  await vi.waitFor(() => expect(cursors).toEqual([null, "c1"]));
  hold = false;
  await invalidateSessionLists(client, "p1");
  await seeMore;
  expect(sessions.result().data?.pages).toHaveLength(1);
  expect(sessions.result().isError).toBe(false);

  expect(readsMorePages(sessions.result(), 2)).toBe(true);
  await sessions.observer.fetchNextPage();
  expect(cursors).toEqual([null, "c1", null, "c2"]);
  expect(
    sessions
      .result()
      .data?.pages.flatMap((page) => page.items.map((s) => s.id)),
  ).toEqual(["s1", "s2", "s3", "s4", "s5", "s6"]);
});

test("retries only the next page when See more failed, keeping the shown Sessions", async () => {
  let fail = true;
  const cursors = stubSessions(() => (fail ? "fail" : "answer"));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  using sessions = observe(client);
  await sessions.observer.fetchNextPage();
  await sessions.observer.fetchNextPage();
  expect(sessions.result().isFetchNextPageError).toBe(true);
  expect(sessions.result().data?.pages).toHaveLength(1);
  // A failure waits for the retry instead of reading again by itself.
  expect(readsMorePages(sessions.result(), 2)).toBe(false);

  fail = false;
  await retrySessions(sessions.result())();
  expect(cursors).toEqual([null, "c1", "c1"]);
  expect(sessions.result().data?.pages).toHaveLength(2);
});

test("retries the whole list when its first page failed", async () => {
  const http = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 503 }),
  );
  vi.stubGlobal("fetch", http);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  using sessions = observe(client);
  await vi.waitFor(() => expect(sessions.result().isError).toBe(true));
  await retrySessions(sessions.result())();
  const cursors = http.mock.calls.map(([input]) =>
    new URL(String(input)).searchParams.get("cursor"),
  );
  expect(cursors).toEqual([null, null]);
});

test.each([
  { loaded: 1, shown: 1, after: 2 },
  { loaded: 2, shown: 2, after: 3 },
  // Pressed while a screen's first page has replaced the pages asked for.
  { loaded: 1, shown: 3, after: 3 },
])(
  "asks for one more page than shown, never fewer ($loaded of $shown)",
  ({ loaded, shown, after }) => {
    const query = {
      data: { pages: Array.from({ length: loaded }) },
      hasNextPage: true,
      isFetching: false,
      isError: false,
    };
    expect(pagesAfterSeeMore(query, shown)).toBe(after);
  },
);

test.each([
  { state: {}, reads: true },
  { state: { isFetching: true }, reads: false },
  { state: { hasNextPage: false }, reads: false },
  { state: { isError: true }, reads: false },
  { state: { data: undefined }, reads: false },
])(
  "reads the next page only while idle with more to read ($state)",
  ({ state, reads }) => {
    const query = {
      data: { pages: [{}] },
      hasNextPage: true,
      isFetching: false,
      isError: false,
      ...state,
    };
    expect(readsMorePages(query, 2)).toBe(reads);
  },
);
