"use client";

import {
  Switch as AriaSwitch,
  type SwitchProps as AriaSwitchProps,
} from "react-aria-components/Switch";
import type { ReactNode, RefAttributes } from "react";
import { cn } from "../../lib/cn";

export function Switch({
  className,
  children,
  ...props
}: Omit<AriaSwitchProps, "className" | "children" | "render"> & {
  className?: string;
  children?: ReactNode;
} & RefAttributes<HTMLLabelElement>) {
  return (
    <AriaSwitch
      {...props}
      data-slot="switch"
      className={cn(
        "group/switch inline-flex w-fit cursor-pointer items-center gap-1.5 text-caption data-disabled:cursor-not-allowed data-disabled:opacity-60 data-readonly:cursor-default",
        className,
      )}
    >
      {children}
      <span
        aria-hidden="true"
        className="inline-flex h-6 w-11 shrink-0 rounded-full group-data-focus-visible/switch:ring-2 group-data-focus-visible/switch:ring-ring group-data-focus-visible/switch:ring-offset-2"
      >
        <span className="flex flex-1 items-center rounded-full bg-control-accent p-px opacity-60 group-data-selected/switch:justify-end group-data-selected/switch:opacity-100">
          <span className="size-5.5 shrink-0 rounded-full bg-background" />
        </span>
      </span>
    </AriaSwitch>
  );
}
