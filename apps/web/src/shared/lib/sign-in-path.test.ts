import { expect, test } from "vitest";
import { safeReturnTo, signInHref } from "./sign-in-path";

test.each([
  "/",
  "/sessions/s1",
  "/diagnostics?runId=a%26b&next=//evil.example#run",
])("returns to %s on this site", (path) => {
  expect(safeReturnTo(path)).toBe(path);
});

test.each([
  undefined,
  null,
  ["/projects"],
  "",
  "projects",
  "https://evil.example/",
  "javascript:alert(1)",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/.//evil.example",
  "/a/..//evil.example",
])("falls back to the account home for %j", (value) => {
  expect(safeReturnTo(value)).toBe("/");
});

test("carries the whole path through the sign-in link", () => {
  expect(signInHref("/")).toBe("/sign-in");
  const href = signInHref("/diagnostics?runId=a&status=failed");
  const url = new URL(href, "https://tailos.example");
  expect(url.pathname).toBe("/sign-in");
  expect(url.searchParams.get("returnTo")).toBe(
    "/diagnostics?runId=a&status=failed",
  );
});
