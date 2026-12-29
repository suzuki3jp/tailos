import { mergeConfig } from "vitest/config";
import shared from "../../config/vitest.mjs";

export default mergeConfig(shared, {
  // Vinext's plugin provides these modules in the app.
  resolve: {
    alias: {
      "next/image": "vinext/shims/image",
      "next/link": "vinext/shims/link",
    },
  },
});
