import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  InfiniteQueryObserver,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import {
  projectSessionsQueryOptions,
  type AccountSession,
} from "@/entities/session";
import { projectsQueryOptions } from "@/features/select-project";
import { SidebarProjects } from "./sidebar-projects";

vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) => createElement("a", props),
}));

afterEach(() => vi.unstubAllGlobals());

const projects = [
  { id: "p1", name: "Alpha", repository: "owner/alpha" },
  { id: "p2", name: "Beta", repository: "owner/beta" },
];

function session(id: string, projectId: string): AccountSession {
  return {
    id,
    title: "Fix the build",
    createdAt: 1_600_000_000_000,
    updatedAt: 1_700_000_000_000,
    unread: false,
    trigger: null,
    latestRun: null,
    project: { id: projectId },
  };
}

/** A Project's Sessions as read by their first page. */
function firstPage(items: AccountSession[], nextCursor: string | null = null) {
  return { pages: [{ items, nextCursor }], pageParams: [""] };
}

/** The markup of each Project's section, in order. */
function sections(client: QueryClient, activeSessionId?: string) {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <SidebarProjects activeSessionId={activeSessionId} />
    </QueryClientProvider>,
  );
  return html.match(/<section.*?<\/section>/gs) ?? [];
}

test("groups same-titled Sessions under their own Project", () => {
  const client = new QueryClient();
  client.setQueryData(projectsQueryOptions().queryKey, projects);
  for (const [id, projectId] of [
    ["s1", "p1"],
    ["s2", "p2"],
  ] as const)
    client.setQueryData(
      projectSessionsQueryOptions(projectId).queryKey,
      firstPage([session(id, projectId)]),
    );
  try {
    const [alpha, beta, ...others] = sections(client, "s2");
    expect(others).toEqual([]);
    expect(alpha).toMatch(/<h2[^>]*>Alpha<\/h2>/);
    expect(alpha).toContain('href="/sessions/s1"');
    expect(alpha).not.toContain("s2");
    expect(alpha).not.toContain("aria-current");
    expect(beta).toMatch(/<h2[^>]*>Beta<\/h2>/);
    expect(beta).toMatch(/href="\/sessions\/s2"[^>]*aria-current="page"/);
    expect(beta).not.toContain("s1");
  } finally {
    client.clear();
  }
});

test("links each Project to a new Session in it, with or without Sessions", () => {
  const client = new QueryClient();
  client.setQueryData(projectsQueryOptions().queryKey, projects);
  client.setQueryData(
    projectSessionsQueryOptions("p1").queryKey,
    firstPage([]),
  );
  client.setQueryData(
    projectSessionsQueryOptions("p2").queryKey,
    firstPage([session("s2", "p2")]),
  );
  try {
    const [alpha, beta] = sections(client);
    expect(alpha).toContain('href="/sessions/new?project=p1"');
    expect(alpha).toContain('aria-label="New session in Alpha"');
    expect(alpha).toContain("No sessions yet.");
    expect(beta).toContain('href="/sessions/new?project=p2"');
    expect(beta).not.toContain("No sessions yet.");
  } finally {
    client.clear();
  }
});

test("offers a retry only for the Project whose Sessions failed", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(null, { status: 503 })),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(projectsQueryOptions().queryKey, projects);
  client.setQueryData(
    projectSessionsQueryOptions("p2").queryKey,
    firstPage([session("s2", "p2")], "more"),
  );
  try {
    await client.prefetchInfiniteQuery(projectSessionsQueryOptions("p1"));
    const [alpha, beta] = sections(client);
    expect(alpha).toContain("Retry sessions in Alpha");
    expect(alpha).toContain('href="/sessions/new?project=p1"');
    expect(alpha).not.toContain("No sessions yet.");
    expect(alpha).not.toContain("See more");
    expect(beta).not.toContain("Retry");
  } finally {
    client.clear();
  }
});

/** Answers p1's Sessions five at a time, then fails or ends after the first. */
function stubProjectSessions(next: "end" | "fail") {
  const http = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const cursor = url.searchParams.get("cursor");
    if (!cursor) {
      const items = [1, 2, 3, 4, 5].map((n) => session(`s${n}`, "p1"));
      return Response.json({ items, nextCursor: "c1" });
    }
    if (next === "fail") return new Response(null, { status: 503 });
    return Response.json({ items: [session("s6", "p1")], nextCursor: null });
  });
  vi.stubGlobal("fetch", http);
  return http;
}

/** Reads the Project's next Sessions, as See more does. */
async function seeMore(client: QueryClient, projectId: string) {
  const observer = new InfiniteQueryObserver(
    client,
    projectSessionsQueryOptions(projectId),
  );
  try {
    await observer.fetchNextPage();
  } finally {
    observer.destroy();
  }
}

function sessionLinks(html: string | undefined) {
  return html?.match(/href="\/sessions\/s\d+"/g) ?? [];
}

test("adds the Project's next five Sessions below its own on See more", async () => {
  const http = stubProjectSessions("end");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(projectsQueryOptions().queryKey, projects);
  client.setQueryData(
    projectSessionsQueryOptions("p2").queryKey,
    firstPage([session("s9", "p2")]),
  );
  try {
    await client.prefetchInfiniteQuery(projectSessionsQueryOptions("p1"));
    const [alpha, beta] = sections(client);
    expect(sessionLinks(alpha)).toHaveLength(5);
    expect(alpha).toContain('aria-label="See more sessions in Alpha"');
    expect(alpha).toContain(">See more</button>");
    expect(beta).not.toContain("See more");

    await seeMore(client, "p1");
    const [expanded] = sections(client);
    expect(sessionLinks(expanded)).toEqual(
      [1, 2, 3, 4, 5, 6].map((n) => `href="/sessions/s${n}"`),
    );
    expect(expanded).not.toContain("See more");
    const requests = http.mock.calls.map(([input]) => new URL(String(input)));
    expect(
      requests.map((url) => [
        url.searchParams.get("limit"),
        url.searchParams.get("cursor"),
        url.searchParams.get("excludeRoutine"),
      ]),
    ).toEqual([
      ["5", null, "true"],
      ["5", "c1", "true"],
    ]);
  } finally {
    client.clear();
  }
});

test("keeps the shown Sessions and retries only the next ones when See more fails", async () => {
  stubProjectSessions("fail");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(projectsQueryOptions().queryKey, projects);
  client.setQueryData(
    projectSessionsQueryOptions("p2").queryKey,
    firstPage([]),
  );
  try {
    await client.prefetchInfiniteQuery(projectSessionsQueryOptions("p1"));
    await seeMore(client, "p1");
    const [alpha] = sections(client);
    expect(sessionLinks(alpha)).toHaveLength(5);
    expect(alpha).toContain("Retry sessions in Alpha");
    expect(alpha).not.toContain("See more");
  } finally {
    client.clear();
  }
});

test.each([
  { status: 401, shown: false },
  { status: 503, shown: true },
])(
  "leaves sign-in to the account footer when Projects fail (HTTP $status)",
  async ({ status, shown }) => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(null, { status })),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    try {
      await client.prefetchQuery(projectsQueryOptions());
      const html = renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <SidebarProjects />
        </QueryClientProvider>,
      );
      expect(html.includes("Retry projects")).toBe(shown);
    } finally {
      client.clear();
    }
  },
);
