import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { accountQueryOptions } from "../api/queries";
import { Account } from "./account";

vi.mock("next/navigation", () => ({}));

afterEach(() => vi.unstubAllGlobals());

test("offers a retry when a refetch fails after a success", async () => {
  const client = new QueryClient();
  const render = () =>
    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Account />
      </QueryClientProvider>,
    );
  const fetch = vi.fn(async () => Response.json({ connectEnabled: false }));
  vi.stubGlobal("fetch", fetch);
  await client.prefetchQuery(accountQueryOptions());
  expect(render()).toContain("ログアウト");

  fetch.mockRejectedValue(new TypeError("fetch failed"));
  await client.prefetchQuery(accountQueryOptions());
  expect(render()).toContain("再試行");
  expect(render()).not.toContain("ログアウト");
  client.clear();
});
