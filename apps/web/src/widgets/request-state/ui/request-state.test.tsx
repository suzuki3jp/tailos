import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { RequestState as SharedRequestState } from "@/shared/ui/request-state";
import { RequestState } from "./request-state";

vi.mock("next/navigation", () => ({}));

test("preserves Shared's missing and retry displays for other failures", () => {
  for (const status of [404, 500, undefined]) {
    const props = { status, missing: "見つかりません。", retry: () => {} };
    expect(renderToStaticMarkup(<RequestState {...props} />)).toBe(
      renderToStaticMarkup(<SharedRequestState {...props} />),
    );
  }
});
