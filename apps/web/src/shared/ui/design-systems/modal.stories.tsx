import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "#.storybook/preview";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Modal } from "./modal";

const meta = preview.meta({
  title: "Design Systems/Modal",
  component: Modal,
  args: { title: "Modal Title", isOpen: true, onOpenChange: fn() },
  argTypes: { children: { control: false } },
});

export const Open = meta.story({
  args: {
    children: ({ close }) => (
      <div className="flex flex-col gap-6">
        <p className="text-body">The content of the modal.</p>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onPress={close}>
            Cancel
          </Button>
          <Button onPress={close}>Save changes</Button>
        </div>
      </div>
    ),
  },
});

/** Opened by the button next to it, and closed by its close button. */
export const WithTrigger = meta.story({
  args: { isOpen: undefined, children: "The content of the modal." },
  render: (args) => (
    <Dialog>
      <Button variant="outline">Open</Button>
      <Modal {...args} />
    </Dialog>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open" }));
    await userEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});
