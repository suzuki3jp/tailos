import { definePreview } from "@storybook/react-vite";
import "../src/app/styles.css";

export default definePreview({
  addons: [],
  parameters: { layout: "padded" },
});
