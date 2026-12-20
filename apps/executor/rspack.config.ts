import { fileURLToPath } from "node:url";

import { defineNestRspackConfig } from "@repo/rspack-config";

const extensions = fileURLToPath(new URL("../extensions", import.meta.resolve("@repo/app-kinds")));

export default defineNestRspackConfig({
  appDir: import.meta.dirname,
  entry: {
    main: "./src/main.ts",
    // Started by the executor for each search, next to it, see src/searcher.ts.
    "search-worker": "./src/search-worker.ts",
  },
  copy: [
    // How Dev runs the kinds the extensions bring, see src/extensions.ts.
    {
      from: extensions,
      to: "extensions",
      ignore: ["**/.venv/**", "**/__pycache__/**", "**/.pytest_cache/**", "**/.ruff_cache/**"],
    },
  ],
});
