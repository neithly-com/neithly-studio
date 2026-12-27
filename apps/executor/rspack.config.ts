import { defineNestRspackConfig } from "@repo/rspack-config";

export default defineNestRspackConfig({
  appDir: import.meta.dirname,
  entry: {
    main: "./src/main.ts",
    // Started by the executor for each search, next to it, see src/searcher.ts.
    "search-worker": "./src/search-worker.ts",
    // Started by the executor to index a branch, next to it, see src/index-runner.ts.
    "index-worker": "./src/index-worker.ts",
    // Loaded by Node before each command of a project, see src/packages/hoisted-packages.ts.
    "hoisted-packages-hook": "./src/hoisted-packages-hook.ts",
  },
});
