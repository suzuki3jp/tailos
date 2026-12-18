import { IconPlus, IconX } from "@tabler/icons-react";
import { fn } from "storybook/test";
import preview from "#.storybook/preview";
import { IconButton } from "./icon-button";

const meta = preview.meta({
  title: "Design Systems/IconButton",
  component: IconButton,
  args: { onPress: fn() },
  argTypes: { children: { control: false } },
});

export const Add = meta.story({
  args: { "aria-label": "Add", children: <IconPlus aria-hidden="true" /> },
});

export const Close = meta.story({
  args: { "aria-label": "Close", children: <IconX aria-hidden="true" /> },
});

export const Disabled = meta.story({
  args: {
    "aria-label": "Add",
    isDisabled: true,
    children: <IconPlus aria-hidden="true" />,
  },
});
