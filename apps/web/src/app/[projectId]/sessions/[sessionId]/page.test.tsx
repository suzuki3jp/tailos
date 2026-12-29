import { expect, test, vi } from "vitest";
import { permanentRedirect } from "next/navigation";
import Page from "./page";

vi.mock("next/navigation", () => ({ permanentRedirect: vi.fn() }));

test("redirects legacy project links to the encoded session URL", async () => {
  await Page({
    params: Promise.resolve({ projectId: "old", sessionId: "a/b" }),
  });
  expect(permanentRedirect).toHaveBeenCalledWith("/sessions/a%2Fb");
});
