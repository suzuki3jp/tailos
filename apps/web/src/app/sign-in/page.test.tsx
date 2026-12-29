import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(`Redirected to ${href}`);
  },
}));

afterEach(() => vi.unstubAllGlobals());

/** A `null` status is a profile request that got no answer. */
function open(status: number | null, query: Record<string, string> = {}) {
  vi.stubGlobal("fetch", async () => {
    if (status === null) throw new TypeError("fetch failed");
    return new Response("{}", { status });
  });
  return Page({ searchParams: Promise.resolve(query) });
}

test.each([
  { returnTo: undefined, to: "/" },
  { returnTo: "/sessions/s1", to: "/sessions/s1" },
  { returnTo: "//evil.example", to: "/" },
])(
  "sends a signed-in visitor from returnTo=$returnTo to $to",
  async ({ returnTo, to }) => {
    await expect(open(200, returnTo ? { returnTo } : {})).rejects.toThrow(
      new Error(`Redirected to ${to}`),
    );
  },
);

test("offers the GitHub login to a signed-out visitor", async () => {
  const html = renderToStaticMarkup(
    await open(401, { returnTo: "/sessions/s1" }),
  );
  expect(html).toContain('method="post"');
  expect(html).toContain('/auth/login?returnTo=%2Fsessions%2Fs1"');
  expect(html).not.toContain('role="alert"');
});

test.each([503, null])(
  "offers a retry that keeps the path when the profile answers %s",
  async (status) => {
    const html = renderToStaticMarkup(
      await open(status, { returnTo: "/sessions/s1" }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('<form action="/sign-in">');
    expect(html).toMatch(/<button [^>]*name="returnTo"/);
    expect(html).toMatch(/<button [^>]*value="\/sessions\/s1"/);
    expect(html).not.toContain("/auth/login");
  },
);

test("reports a failed login", async () => {
  const html = renderToStaticMarkup(
    await open(401, { error: "access_denied" }),
  );
  expect(html).toContain('role="alert"');
  expect(html).toContain('/auth/login"');
});
