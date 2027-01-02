import {
  dehydrate,
  hydrate,
  InfiniteQueryObserver,
  QueryClient,
} from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { keepShownSessions, refreshShownSessions } from "./keep-shown-sessions";
import { projectSessionsQueryOptions } from "./project-sessions";

afterEach(() => vi.unstubAllGlobals());

const options = projectSessionsQueryOptions("p1");

/** Pages of one Session each, named after the read they come from. */
function pages(read: string, count: number) {
  return {
    pages: Array.from({ length: count }, (_, n) => ({
      items: [
        {
          id: `${read}-${n + 1}`,
          title: read,
          createdAt: 1,
          updatedAt: 1,
          unread: false,
          trigger: null,
          latestRun: null,
          project: { id: "p1" },
        },
      ],
      nextCursor: `${n + 1}`,
    })),
    pageParams: Array.from({ length: count }, (_, n) => (n ? `${n}` : "")),
  };
}

/** A screen's state, whose server read only the first page at `updatedAt`. */
function screenState(updatedAt: number) {
  const server = new QueryClient();
  server.setQueryData(options.queryKey, pages("server", 1), { updatedAt });
  server.setQueryData(["other"], "server", { updatedAt });
  const state = dehydrate(server);
  server.clear();
  return state;
}

function shownIds(client: QueryClient) {
  return client
    .getQueryData(options.queryKey)
    ?.pages.flatMap((page) => page.items.map((item) => item.id));
}

/** Answers the page after each cursor. */
function stubSessions() {
  const cursors: (string | null)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => {
      const cursor = new URL(String(input)).searchParams.get("cursor");
      cursors.push(cursor);
      return Response.json(pages("latest", 3).pages[Number(cursor ?? 0)]);
    }),
  );
  return cursors;
}

test.each([{ sidebar: "shown" }, { sidebar: "closed" }])(
  "keeps the expanded Sessions until all their pages are read again (sidebar $sidebar)",
  async ({ sidebar }) => {
    const cursors = stubSessions();
    const client = new QueryClient();
    client.setQueryData(options.queryKey, pages("browser", 3), {
      updatedAt: 1,
    });
    client.setQueryData(["other"], "browser", { updatedAt: 1 });
    const counts = new Set<number | undefined>();
    const observer = new InfiniteQueryObserver(client, {
      ...options,
      staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe((result) =>
      counts.add(result.data?.pages.length),
    );
    if (sidebar === "closed") unsubscribe();
    try {
      const kept = keepShownSessions(client, screenState(2));
      hydrate(client, kept.state);
      expect(client.getQueryData(["other"])).toBe("server");
      expect(shownIds(client)).toEqual(["browser-1", "browser-2", "browser-3"]);

      await refreshShownSessions(client, kept.outdated);
      expect(cursors).toEqual([null, "1", "2"]);
      expect(shownIds(client)).toEqual(["latest-1", "latest-2", "latest-3"]);
      expect([...counts]).toEqual(sidebar === "shown" ? [3] : []);
    } finally {
      unsubscribe();
      client.clear();
    }
  },
);

test("keeps the expanded Sessions without reading again when the screen's are older", async () => {
  const cursors = stubSessions();
  const client = new QueryClient();
  client.setQueryData(options.queryKey, pages("browser", 2), { updatedAt: 2 });
  try {
    const kept = keepShownSessions(client, screenState(1));
    hydrate(client, kept.state);
    await refreshShownSessions(client, kept.outdated);
    expect(shownIds(client)).toEqual(["browser-1", "browser-2"]);
    expect(cursors).toEqual([]);
  } finally {
    client.clear();
  }
});

test.each([{ loaded: 0 }, { loaded: 1 }])(
  "takes the screen's Sessions when nothing was expanded ($loaded pages)",
  ({ loaded }) => {
    const client = new QueryClient();
    if (loaded)
      client.setQueryData(options.queryKey, pages("browser", loaded), {
        updatedAt: 1,
      });
    try {
      const kept = keepShownSessions(client, screenState(2));
      hydrate(client, kept.state);
      expect(kept.outdated).toEqual([]);
      expect(shownIds(client)).toEqual(["server-1"]);
    } finally {
      client.clear();
    }
  },
);
