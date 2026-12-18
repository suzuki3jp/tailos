import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { SessionRow } from "./session-row";

vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) => createElement("a", props),
}));

test("rows without unread display enabled keep the Routine list free of marks", () => {
  const session = {
    id: "s1",
    title: "Session",
    createdAt: 1,
    updatedAt: 2,
    unread: true,
    project: { id: "p1" },
    latestRun: null,
    trigger: null,
  };
  const html = renderToStaticMarkup(<SessionRow session={session} now={3} />);
  expect(html).toContain("Session");
  expect(html).not.toContain("Unread");
});
