"use client";

import { IconCheck, IconChevronRight } from "@tabler/icons-react";
import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import {
  Header,
  Keyboard,
  Menu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Popover,
  Separator,
  SubmenuTrigger,
  Text,
  type MenuItemProps,
  type MenuSectionProps,
  type PopoverProps,
} from "react-aria-components/Menu";
import { cn } from "../../lib/cn";

export function DropdownMenu(props: ComponentProps<typeof MenuTrigger>) {
  return <MenuTrigger {...props} />;
}

export function DropdownMenuSub(props: ComponentProps<typeof SubmenuTrigger>) {
  return <SubmenuTrigger {...props} />;
}

type DropdownMenuContentProps = Pick<
  PopoverProps,
  "placement" | "offset" | "crossOffset"
> & {
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
};

export function DropdownMenuContent({
  children,
  className,
  offset = 4,
  "aria-label": ariaLabel,
  ...props
}: DropdownMenuContentProps) {
  return (
    <Popover
      {...props}
      offset={offset}
      data-slot="dropdown-menu-content"
      className={cn(
        "z-50 flex max-w-80 min-w-36 flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 motion-safe:data-entering:animate-in motion-safe:data-entering:fade-in-0 motion-safe:data-exiting:animate-out motion-safe:data-exiting:fade-out-0 duration-100",
        className,
      )}
    >
      <Menu
        aria-label={ariaLabel}
        className="min-h-0 overflow-y-auto p-1 outline-none"
      >
        {children}
      </Menu>
    </Popover>
  );
}

// The cross offset cancels the menu padding, so the first item of the submenu
// lines up with the item that opened it.
export function DropdownMenuSubContent(props: DropdownMenuContentProps) {
  return <DropdownMenuContent crossOffset={-4} {...props} />;
}

type DropdownMenuGroupProps = Pick<
  MenuSectionProps<object>,
  | "selectionMode"
  | "selectedKeys"
  | "defaultSelectedKeys"
  | "onSelectionChange"
  | "disallowEmptySelection"
  | "shouldCloseOnSelect"
> & { children: ReactNode } & (
    | { label: string; "aria-label"?: never }
    | { "aria-label": string; label?: never }
  );

export function DropdownMenuGroup({
  label,
  children,
  ...props
}: DropdownMenuGroupProps) {
  return (
    <MenuSection {...props} data-slot="dropdown-menu-group">
      {label && (
        <Header className="px-1.5 py-1 text-xs text-muted-foreground">
          {label}
        </Header>
      )}
      {children}
    </MenuSection>
  );
}

// The menu would clip the shared focus outline, so draw it inside the item.
const dropdownMenuItemVariants = cva(
  "group/item relative flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-control outline-none [--focus-outline-offset:-2px] select-none data-disabled:cursor-default data-disabled:opacity-50 data-selection-mode:pr-8 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "data-focused:bg-accent data-focused:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground",
        destructive:
          "text-destructive-surface-foreground data-focused:bg-destructive-surface",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

type DropdownMenuItemProps = Pick<
  MenuItemProps,
  | "id"
  | "isDisabled"
  | "onAction"
  | "shouldCloseOnSelect"
  | "href"
  | "target"
  | "rel"
> &
  VariantProps<typeof dropdownMenuItemVariants> & {
    children: string;
    icon?: ReactNode;
    shortcut?: string;
    className?: string;
  } & (
    | { description?: string; value?: never }
    /** The current choice of the submenu the item opens. */
    | { value?: string; description?: never }
  );

export function DropdownMenuItem({
  children,
  icon,
  description,
  value,
  shortcut,
  variant,
  className,
  ...props
}: DropdownMenuItemProps) {
  return (
    <MenuItem
      {...props}
      textValue={children}
      data-slot="dropdown-menu-item"
      className={cn(dropdownMenuItemVariants({ variant }), className)}
      render={(domProps) =>
        "href" in domProps && domProps.href ? (
          <Link {...domProps} href={domProps.href} />
        ) : (
          <div {...(domProps as ComponentProps<"div">)} />
        )
      }
    >
      {({ hasSubmenu }) => (
        <>
          {icon && (
            <span
              aria-hidden="true"
              className={cn(
                "flex",
                variant !== "destructive" && "text-muted-foreground",
              )}
            >
              {icon}
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
            <Text slot="label">{children}</Text>
            {description && (
              <Text
                slot="description"
                className="text-xs text-muted-foreground"
              >
                {description}
              </Text>
            )}
          </span>
          {value && (
            <Text
              slot="description"
              className="max-w-32 shrink-0 truncate pl-4 text-muted-foreground"
            >
              {value}
            </Text>
          )}
          {shortcut && (
            <Keyboard className="shrink-0 pl-4 font-sans text-xs tracking-widest text-muted-foreground">
              {shortcut}
            </Keyboard>
          )}
          {hasSubmenu && (
            <IconChevronRight
              aria-hidden="true"
              className="text-muted-foreground"
            />
          )}
          <IconCheck
            aria-hidden="true"
            className="absolute right-2 hidden group-data-selected/item:block"
          />
        </>
      )}
    </MenuItem>
  );
}

export function DropdownMenuSeparator() {
  return (
    <Separator
      data-slot="dropdown-menu-separator"
      className="-mx-1 my-1 h-px border-0 bg-border"
    />
  );
}
