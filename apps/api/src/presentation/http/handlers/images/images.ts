import { Hono } from "hono";
import type { Bindings } from "@/bindings.ts";

type PublishedImage = { body: BodyInit; contentType: string; size?: number };

/** Shows published images to anyone who knows their URL. */
export function createImageRoutes(
  read: (env: Bindings, id: string) => Promise<PublishedImage | null>,
) {
  return new Hono<{ Bindings: Bindings }>().get("/:id", async (c) => {
    const image = await read(c.env, c.req.param("id"));
    if (!image) return c.json({ error: "not_found" }, 404);
    return c.body(image.body as ReadableStream, 200, {
      "Content-Type": image.contentType,
      ...(image.size !== undefined && { "Content-Length": `${image.size}` }),
      // Short, so that a removed image does not stay visible for long.
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
  });
}
