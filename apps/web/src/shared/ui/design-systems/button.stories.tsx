import { fn } from "storybook/test";
import preview from "#.storybook/preview";
import { Button } from "./button";

const meta = preview.meta({
  title: "Design Systems/Button",
  component: Button,
  args: { children: "Label", onPress: fn() },
});

export const Default = meta.story({});

export const Secondary = meta.story({ args: { variant: "secondary" } });

export const Destructive = meta.story({ args: { variant: "destructive" } });

export const Disabled = meta.story({
  args: { variant: "secondary", isDisabled: true },
});
