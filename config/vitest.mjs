import { defineConfig } from "vitest/config";

// Each app loads this with its own root and tsconfig.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  // Only stops a test that hangs: many start a database or real processes,
  // which can take more than the default 5 seconds on a busy CI machine.
  test: { testTimeout: 30_000 },
});
