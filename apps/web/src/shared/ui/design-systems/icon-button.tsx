"use client";

import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from "react-aria-components/Button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode, RefAttributes } from "react";
import { cn } from "../../lib/cn";

/** Also styles a link that looks like an IconButton. */
export const iconButtonVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-sm border border-transparent text-foreground transition-colors outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-focus-visible:border-border data-hovered:bg-control-accent/60 data-pressed:bg-control-accent/60 [a&]:hover:bg-control-accent/60 [a&]:focus-visible:border-border data-invalid:border-destructive-surface-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      size: {
        /** 20px with a 16px icon, MINI in Figma. */
        mini: "size-5 [&_svg:not([class*='size-'])]:size-4",
        /** 24px, S in Figma. */
        sm: "size-6",
        /** 28px, M in Figma. */
        md: "size-7",
        /** 32px, L in Figma. */
        lg: "size-8",
      },
    },
    defaultVariants: { size: "md" },
  },
);

/**
 * A square button with a 20px default icon: 24px (`sm`), 28px (`md`) or 32px
 * (`lg`), or 20px with a 16px icon (`mini`). Home / Design Systems / IconButton
 * in Figma. With no visible text, it needs an `aria-label`.
 */
export function IconButton({
  className,
  children,
  size,
  isInvalid,
  ...props
}: Omit<AriaButtonProps, "className" | "children" | "render"> &
  VariantProps<typeof iconButtonVariants> & {
    "aria-label": string;
    className?: string;
    children: ReactNode;
    /** Outlines the button in red, as when what it acts on is invalid. */
    isInvalid?: boolean;
  } & RefAttributes<HTMLButtonElement>) {
  return (
    <AriaButton
      data-slot="icon-button"
      data-invalid={isInvalid || undefined}
      className={cn(iconButtonVariants({ size }), className)}
      {...props}
    >
      {children}
    </AriaButton>
  );
}
