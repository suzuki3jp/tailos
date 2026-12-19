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

test("uses a 20px icon for 24px, 28px and 32px buttons", () => {
  const icon = "[&_svg:not([class*='size-'])]:size-5";
  expect(classes({ size: "sm" })).toEqual(
    expect.arrayContaining(["size-6", icon]),
  );
  expect(classes({})).toEqual(expect.arrayContaining(["size-7", icon]));
  expect(classes({ size: "lg" })).toEqual(
    expect.arrayContaining(["size-8", icon]),
  );
});
