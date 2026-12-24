import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
    client.setQueryData(projectSessionsQueryOptions(projectId).queryKey, [
      session(id, projectId),
    ]);
  try {
    const [alpha, beta, ...others] = sections(client, "s2");
    expect(others).toEqual([]);
    expect(alpha).toMatch(/<h2[^>]*>Alpha<\/h2>/);
    expect(alpha).toContain('href="/p1/sessions/s1"');
    expect(alpha).not.toContain("s2");
    expect(alpha).not.toContain("aria-current");
    expect(beta).toMatch(/<h2[^>]*>Beta<\/h2>/);
    expect(beta).toMatch(/href="\/p2\/sessions\/s2"[^>]*aria-current="page"/);
    expect(beta).not.toContain("s1");
  } finally {
    client.clear();
  }
});

test("links each Project to a new Session in it, with or without Sessions", () => {
  const client = new QueryClient();
  client.setQueryData(projectsQueryOptions().queryKey, projects);
  client.setQueryData(projectSessionsQueryOptions("p1").queryKey, []);
  client.setQueryData(projectSessionsQueryOptions("p2").queryKey, [
    session("s2", "p2"),
  ]);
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
  client.setQueryData(projectSessionsQueryOptions("p2").queryKey, [
    session("s2", "p2"),
  ]);
  try {
    await client.prefetchQuery(projectSessionsQueryOptions("p1"));
    const [alpha, beta] = sections(client);
    expect(alpha).toContain("Retry sessions in Alpha");
    expect(alpha).toContain('href="/sessions/new?project=p1"');
    expect(alpha).not.toContain("No sessions yet.");
    expect(beta).not.toContain("Retry");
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
