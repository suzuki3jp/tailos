"use client";

import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from "react-aria-components/Button";
import type { ReactNode, RefAttributes } from "react";
import { cn } from "../../lib/cn";

/**
 * A 32px square button showing only a 20px icon. Home / Design Systems /
 * IconButton in Figma. With no visible text, it needs an `aria-label`.
 */
export function IconButton({
  className,
  children,
  ...props
}: Omit<AriaButtonProps, "className" | "children" | "render"> & {
  "aria-label": string;
  className?: string;
  children: ReactNode;
} & RefAttributes<HTMLButtonElement>) {
  return (
    <AriaButton
      data-slot="icon-button"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-sm border border-transparent text-foreground transition-colors outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-focus-visible:border-border data-hovered:bg-control-accent/60 data-pressed:bg-control-accent/60 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      {...props}
    >
      {children}
    </AriaButton>
  );
}
