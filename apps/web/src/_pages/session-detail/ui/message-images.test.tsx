import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MessageImages } from "./message-images";

test("shows a reply's images from the Session's API, in order", () => {
  const html = renderToStaticMarkup(
    <MessageImages
      sessionId="session 1"
      images={[
        { id: "first", alt: "The settings page" },
        { id: "second", alt: "The menu <open>" },
      ]}
    />,
  );
  const sources = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map(
    ([, src]) => new URL(src!, "https://tailos.example").pathname,
  );
  expect(sources).toEqual([
    expect.stringMatching(/\/sessions\/session%201\/images\/first$/),
    expect.stringMatching(/\/sessions\/session%201\/images\/second$/),
  ]);
  expect(html).toContain('alt="The settings page"');
  expect(html).toContain(
    'aria-label="Open Image 2 of 2: The menu &lt;open&gt;"',
  );
  // The larger view opens only when chosen.
  expect(html).not.toContain("<figure");
});

test("shows nothing for a message without images", () => {
  expect(renderToStaticMarkup(<MessageImages sessionId="s" />)).toBe("");
  expect(
    renderToStaticMarkup(<MessageImages sessionId="s" images={[]} />),
  ).toBe("");
});
