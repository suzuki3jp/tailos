import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) =>
    createElement("a", { ...props, "data-next-link": true }),
}));

afterEach(() => vi.unstubAllGlobals());

test("renders prefetched session and execution history without waiting for the live connection", async () => {
  const http = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === "/v1/account/profile")
      return Response.json({
        name: "Session Operator",
        email: "session@example.test",
        image: null,
      });
    if (path.endsWith("/timeline"))
      return Response.json({
        items: [],
        captures: [],
        cursor: 0,
        before: null,
      });
    if (path === "/v1/sessions")
      return Response.json({
        items: [
          {
            id: "session",
            title: "Sample session",
            project: { id: "project" },
          },
          { id: "other", title: "Other session", project: { id: "project" } },
        ],
        nextCursor: null,
      });
    if (path === "/v1/projects")
      return Response.json({
        items: [
          { id: "project", name: "Sample project", repository: "owner/repo" },
        ],
        nextCursor: null,
      });
    if (path === "/v1/projects/project/sessions")
      return Response.json({
        items: [
          {
            id: "session",
            title: "Sample session",
            project: { id: "project" },
          },
        ],
        nextCursor: null,
      });
    if (path === "/v1/sessions/session")
      return Response.json({
        projectName: "Deleted project",
        session: {
          projectId: "project",
          id: "session",
          title: "Sample session",
        },
        messages: [
          {
            id: "prompt",
            authorKind: "automation",
            body: "**Prompt**",
            jobContext: { github: { kind: "issue", number: 166 } },
          },
          {
            id: "reply",
            authorKind: "agent",
            runId: "run",
            body: "<b>Reply</b>",
          },
        ],
        runs: [
          {
            id: "run",
            startMessageId: "prompt",
            status: "succeeded",
            engine: "claude",
            model: null,
            effort: null,
            agentDurationMs: 752_000,
            result: null,
            errorCode: null,
          },
        ],
        timeline: { items: [], captures: [], cursor: 0, before: null },
      });
    throw new Error(`Unexpected request to ${path}`);
  });
  vi.stubGlobal("fetch", http);
  const page = await Page({
    params: Promise.resolve({ sessionId: "session" }),
  });
  const { Providers } = await import("@/app/providers");
  const html = renderToStaticMarkup(<Providers>{page}</Providers>);
  const skipLink = html.match(
    /<a[^>]*href="#page-content"[^>]*>Skip to content<\/a>/,
  );
  const sidebar = html.indexOf('<aside aria-label="Project sidebar"');
  expect(skipLink).not.toBeNull();
  expect(skipLink?.[0]).not.toContain("data-next-link");
  expect(sidebar).toBeGreaterThan(skipLink?.index ?? Infinity);
  expect(html).toContain('id="page-content" tabindex="-1"');
  expect(html).toContain("Sample project");
  // The header's name comes with the Session, not from the sidebar's Projects.
  expect(html).toContain("Deleted project");
  // The sidebar marks the open Session; no right panel lists them.
  expect(html).toMatch(
    /<a[^>]*href="\/sessions\/session"[^>]*aria-current="page"[^>]*>/,
  );
  expect(html).toContain('href="/sessions/other"');
  expect(html).not.toContain("Resize session list");
  expect(html).not.toContain('id="project-sessions"');
  expect(html).toContain("<strong>Prompt</strong>");
  expect(html).toMatch(
    /<strong>Prompt<\/strong><\/p><\/div><div[^>]*><p[^>]*>Structured Job Context[\s\S]*?&quot;number&quot;: 166[\s\S]*?<\/pre><\/div><\/div><\/li>/,
  );
  expect(html).toContain("&lt;b&gt;Reply&lt;/b&gt;");
  // The reply is named after its Run's Model Provider, which the composer keeps.
  expect(html).toContain('<span class="sr-only">Claude</span>');
  expect(html).toContain("Claude default");
  expect(html).toContain("Worked for 12m 32s");
  expect(html).toContain("<summary");
  expect(html).not.toContain("Execution history could not be loaded.");
  expect(html).toContain("Session Operator");
  expect(html).toContain("session@example.test");
  expect(html).toContain('href="/sessions/new?project=project"');
  expect(http).toHaveBeenCalledTimes(5);
});

test("keeps the conversation visible for a session without a project", async () => {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(String(input)).pathname;
    if (path === "/v1/sessions/legacy")
      return Response.json({
        projectName: null,
        session: { id: "legacy", projectId: null },
        messages: [
          { id: "prompt", authorKind: "user", body: "Earlier conversation" },
        ],
        runs: [],
        timeline: { items: [], captures: [], cursor: 0, before: null },
      });
    if (path === "/v1/account/profile")
      return Response.json({
        name: "Operator",
        email: "user@example.test",
        image: null,
      });
    return Response.json({ items: [], nextCursor: null });
  });
  const page = await Page({ params: Promise.resolve({ sessionId: "legacy" }) });
  const { Providers } = await import("@/app/providers");
  const html = renderToStaticMarkup(<Providers>{page}</Providers>);
  expect(html).toContain("Earlier conversation");
});

test.each([
  { name: "401", respond: () => failed(401), text: "GitHub でログイン" },
  { name: "404", respond: () => failed(404), text: "見つかりません" },
  { name: "503", respond: () => failed(503), text: "再試行" },
  {
    name: "a network error",
    respond: () => {
      throw new TypeError("network");
    },
    text: "再試行",
  },
])("explains $name inside the page", async ({ respond, text }) => {
  vi.stubGlobal("fetch", async (input: string) =>
    new URL(String(input)).pathname === "/v1/sessions/session"
      ? respond()
      : failed(503),
  );
  const page = await Page({
    params: Promise.resolve({ sessionId: "session" }),
  });
  const { Providers } = await import("@/app/providers");
  const html = renderToStaticMarkup(<Providers>{page}</Providers>);
  expect(html).toContain('aria-label="Project sidebar"');
  expect(html).toContain(text);
});

function failed(status: number) {
  return Response.json({ error: "failed" }, { status });
}
