import { IconPlus } from "@tabler/icons-react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { IconButton } from "./icon-button";

function classes(props: Partial<Parameters<typeof IconButton>[0]>) {
  const html = renderToStaticMarkup(
    <IconButton aria-label="Add" {...props}>
      <IconPlus aria-hidden="true" />
    </IconButton>,
  );
  const value = html.match(/<button[^>]*class="([^"]*)"/)?.[1] ?? "";
  return value.replaceAll("&amp;", "&").replaceAll("&#x27;", "'").split(" ");
}

test("is 24px, 28px or 32px, with a 16px icon only when small", () => {
  const icon = (size: 4 | 5) => `[&_svg:not([class*='size-'])]:size-${size}`;
  expect(classes({ size: "sm" })).toEqual(
    expect.arrayContaining(["size-6", icon(4)]),
  );
  expect(classes({ size: "sm" })).not.toContain(icon(5));
  expect(classes({})).toEqual(expect.arrayContaining(["size-7", icon(5)]));
  expect(classes({ size: "lg" })).toEqual(
    expect.arrayContaining(["size-8", icon(5)]),
  );
});
