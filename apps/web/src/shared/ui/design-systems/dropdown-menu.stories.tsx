import {
  IconCopy,
  IconDots,
  IconExternalLink,
  IconPencil,
  IconShare,
  IconTrash,
} from "@tabler/icons-react";
import { fn, screen } from "storybook/test";
import preview from "#.storybook/preview";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
} from "./dropdown-menu";

const meta = preview.meta({
  title: "Design Systems/DropdownMenu",
  component: DropdownMenu,
  args: { defaultOpen: true, onOpenChange: fn() },
  argTypes: { children: { control: false } },
});

export const Actions = meta.story({
  args: {
    children: (
      <>
        <Button variant="outline">Actions</Button>
        <DropdownMenuContent>
          <DropdownMenuItem icon={<IconPencil />} shortcut="⌘R">
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            icon={<IconCopy />}
            description="Includes every message"
          >
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            icon={<IconExternalLink />}
            href="https://github.com"
            target="_blank"
            rel="noreferrer"
          >
            Open GitHub
          </DropdownMenuItem>
          <DropdownMenuItem icon={<IconShare />} isDisabled>
            Share
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            icon={<IconTrash />}
            shortcut="⌘⌫"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </>
    ),
  },
});

export const IconTrigger = meta.story({
  args: {
    children: (
      <>
        <Button variant="ghost" size="icon" aria-label="More actions">
          <IconDots aria-hidden="true" />
        </Button>
        <DropdownMenuContent>
          <DropdownMenuItem>Rename</DropdownMenuItem>
          <DropdownMenuItem>Duplicate</DropdownMenuItem>
        </DropdownMenuContent>
      </>
    ),
  },
});

export const Selection = meta.story({
  args: {
    children: (
      <>
        <Button variant="outline">View</Button>
        <DropdownMenuContent>
          <DropdownMenuGroup
            label="Show"
            selectionMode="multiple"
            defaultSelectedKeys={["status"]}
          >
            <DropdownMenuItem id="status">Status</DropdownMenuItem>
            <DropdownMenuItem id="repository">Repository</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup
            label="Sort by"
            selectionMode="single"
            disallowEmptySelection
            defaultSelectedKeys={["newest"]}
          >
            <DropdownMenuItem id="newest">Newest</DropdownMenuItem>
            <DropdownMenuItem id="oldest">Oldest</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </>
    ),
  },
});

export const Submenu = meta.story({
  args: {
    children: (
      <>
        <Button variant="outline">Actions</Button>
        <DropdownMenuContent>
          <DropdownMenuItem icon={<IconPencil />}>Rename</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuItem icon={<IconShare />}>Share</DropdownMenuItem>
            <DropdownMenuSubContent>
              <DropdownMenuItem>Email</DropdownMenuItem>
              <DropdownMenuItem>Copy link</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </>
    ),
  },
  play: async ({ userEvent }) => {
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Share" }),
    );
    await screen.findByRole("menuitem", { name: "Email" });
  },
});
