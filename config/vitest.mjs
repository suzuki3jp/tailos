import { defineConfig } from "vitest/config";

// Each app loads this with its own root and tsconfig.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Only stops a test that hangs: some start real processes, which can take
    // more than the default 5 seconds on a busy CI machine.
    testTimeout: 30_000,
    // node:sqlite backs the in-memory D1 of the API tests.
    execArgv: ["--disable-warning=ExperimentalWarning"],
  },
});
