"use client";

import { IconX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Dialog, Heading } from "react-aria-components/Dialog";
import {
  Modal as AriaModal,
  ModalOverlay,
  type ModalOverlayProps,
} from "react-aria-components/Modal";
import { cn } from "../../lib/cn";
import { IconButton } from "./icon-button";

type ModalProps = Pick<
  ModalOverlayProps,
  | "isOpen"
  | "defaultOpen"
  | "onOpenChange"
  | "isDismissable"
  | "isKeyboardDismissDisabled"
> & {
  /** The heading, which also names the dialog. */
  title: ReactNode;
  /** The content, or a function of `close` for actions that end the dialog. */
  children: ReactNode | ((renderProps: { close: () => void }) => ReactNode);
  className?: string;
};

/**
 * A centred dialog with a title and a close button over the page. Home /
 * Design Systems / Modal in Figma. Open it with `isOpen`, or put it inside a
 * `Dialog` next to the button that opens it.
 */
export function Modal({
  title,
  children,
  className,
  isDismissable = true,
  ...props
}: ModalProps) {
  return (
    <ModalOverlay
      {...props}
      isDismissable={isDismissable}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/10 p-4 motion-safe:transition-opacity motion-safe:duration-150 data-entering:opacity-0 data-exiting:opacity-0 supports-backdrop-filter:backdrop-blur-xs"
    >
      <AriaModal
        data-slot="modal"
        className={cn(
          "flex max-h-full w-full max-w-150 flex-col overflow-y-auto rounded-[0.75rem] bg-background p-6 text-foreground shadow-lg motion-safe:transition motion-safe:duration-200 data-entering:scale-95 data-entering:opacity-0 data-exiting:scale-95 data-exiting:opacity-0",
          className,
        )}
      >
        <Dialog className="flex flex-col gap-6 outline-none">
          {({ close }) => (
            <>
              <div className="flex items-center justify-between gap-4">
                <Heading
                  slot="title"
                  level={2}
                  className="min-w-0 text-page-title font-semibold text-foreground"
                >
                  {title}
                </Heading>
                <IconButton size="lg" aria-label="Close" onPress={close}>
                  <IconX aria-hidden="true" />
                </IconButton>
              </div>
              {typeof children === "function" ? children({ close }) : children}
            </>
          )}
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}
