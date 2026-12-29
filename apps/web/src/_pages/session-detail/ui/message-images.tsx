"use client";

import Image from "next/image";
import { Button, Dialog, Modal } from "@/shared/ui/design-systems";
import { sessionImageUrl } from "../api/session-image";

// The API checks the login for each image, so none may pass the optimizer and
// its public cache. Their sizes are unknown until loaded, and CSS sets them.
const privateImage = { unoptimized: true, width: 0, height: 0 };

type AttachedImage = { id: string; alt: string };

/**
 * The images an Agent attached to its reply, below it in the order they were
 * attached. Each opens larger. Only Tailos's own images show: the reply's
 * Markdown never loads one.
 */
export function MessageImages({
  sessionId,
  images,
}: {
  sessionId: string;
  images?: readonly AttachedImage[];
}) {
  if (!images?.length) return null;
  return (
    <ul aria-label="Attached images" className="flex flex-wrap gap-3">
      {images.map((image, index) => {
        const src = sessionImageUrl(sessionId, image.id);
        const label = `Image ${index + 1} of ${images.length}`;
        return (
          <li key={image.id} className="max-w-full">
            <Dialog>
              <Button
                unstyled
                aria-label={`Open ${label}: ${image.alt}`}
                className="block max-w-full overflow-hidden rounded-lg border border-border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-hovered:opacity-90"
              >
                <Image
                  {...privateImage}
                  src={src}
                  alt={image.alt}
                  className="h-40 w-auto max-w-full object-contain"
                />
              </Button>
              <Modal title={label} className="max-w-[min(64rem,100%)]">
                <figure className="flex flex-col gap-3">
                  <Image
                    {...privateImage}
                    src={src}
                    alt={image.alt}
                    loading="eager"
                    className="h-auto max-h-[70dvh] w-full object-contain"
                  />
                  <figcaption className="text-body text-muted-foreground">
                    {image.alt}
                  </figcaption>
                </figure>
              </Modal>
            </Dialog>
          </li>
        );
      })}
    </ul>
  );
}
