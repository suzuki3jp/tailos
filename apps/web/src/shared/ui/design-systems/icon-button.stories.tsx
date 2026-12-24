import { IconPlus, IconX } from "@tabler/icons-react";
import { fn } from "storybook/test";
import preview from "#.storybook/preview";
import { IconButton } from "./icon-button";

const meta = preview.meta({
  title: "Design Systems/IconButton",
  component: IconButton,
  args: {
    "aria-label": "Add",
    children: <IconPlus aria-hidden="true" />,
    onPress: fn(),
  },
  argTypes: {
    children: { control: false },
    size: { control: "inline-radio", options: ["mini", "sm", "md", "lg"] },
  },
});

/** 20px with a 16px icon, as in the sidebar. */
export const Mini = meta.story({ args: { size: "mini" } });

/** 24px. */
export const Small = meta.story({ args: { size: "sm" } });

/** 28px. */
export const Medium = meta.story({});

/** 32px, as in Modal. */
export const Large = meta.story({ args: { size: "lg" } });

export const Close = meta.story({
  args: { "aria-label": "Close", children: <IconX aria-hidden="true" /> },
});

export const Invalid = meta.story({ args: { isInvalid: true } });

export const Disabled = meta.story({ args: { isDisabled: true } });
