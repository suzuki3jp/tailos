import { mergeConfig } from "vitest/config";
import shared from "../../config/vitest.mjs";

export default mergeConfig(shared, {
  // Vinext's plugin provides this module in the app.
  resolve: { alias: { "next/link": "vinext/shims/link" } },
});
