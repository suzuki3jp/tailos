import { defineMain } from "@storybook/react-vite/node";

export default defineMain({
  stories: ["../src/**/*.stories.tsx"],
  framework: {
    name: "@storybook/react-vite",
    options: {
      // The app's Vite config starts vinext and the Worker runtime.
      builder: { viteConfigPath: ".storybook/vite.config.ts" },
    },
  },
  // TypeScript 7.0 has no API for Storybook to read prop types for Controls.
  typescript: { docgenSpecifier: "@typescript/typescript6" },
  core: { disableTelemetry: true },
});
