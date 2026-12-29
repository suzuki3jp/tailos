import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { accountSessionsQueryOptions } from "@/entities/session";
import { SessionList } from "./session-list";

vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) => createElement("a", props),
}));

vi.mock("next/navigation", () => ({}));

afterEach(() => vi.unstubAllGlobals());

test("renders only the first five sessions and retains the full response in cache", async () => {
  const items = Array.from({ length: 6 }, (_, index) => ({
    id: `s${index + 1}`,
    title: `Session ${index + 1}`,
    updatedAt: 1_700_000_000_000 - index,
    unread: index === 0,
    trigger: null,
    latestRun: null,
  }));
  const page = { items, nextCursor: "next" };
  const http = vi.fn<typeof fetch>(async () => Response.json(page));
  vi.stubGlobal("fetch", http);
  const client = new QueryClient();
  const options = accountSessionsQueryOptions();
  try {
    await client.fetchInfiniteQuery(options);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <SessionList />
      </QueryClientProvider>,
    );
    expect(html.match(/href="\/sessions\/s\d+"/g)).toEqual(
      items.slice(0, 5).map(({ id }) => `href="/sessions/${id}"`),
    );
    expect(html.match(/Unread/g)).toHaveLength(1);
    expect(html).not.toContain("Load more sessions");
    expect(client.getQueryData(options.queryKey)).toMatchObject({
      pages: [page],
    });
    expect(http).toHaveBeenCalledTimes(1);
    expect(
      new URL(String(http.mock.calls[0]?.[0])).searchParams.has("limit"),
    ).toBe(false);
  } finally {
    client.clear();
  }
});
