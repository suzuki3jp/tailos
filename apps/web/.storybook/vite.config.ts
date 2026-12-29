import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "next/image": fileURLToPath(new URL("./next-image.tsx", import.meta.url)),
      "next/link": fileURLToPath(new URL("./next-link.tsx", import.meta.url)),
    },
  },
  plugins: [tailwindcss(), react()],
});
