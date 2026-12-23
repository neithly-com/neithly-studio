import { fileURLToPath } from "node:url";

import { defineNestRspackConfig } from "@repo/rspack-config";

const migrations = fileURLToPath(new URL("../migrations", import.meta.resolve("@repo/db")));
const generatorBase = fileURLToPath(new URL("../base", import.meta.resolve("@repo/generator")));
const extensionSdk = fileURLToPath(new URL("..", import.meta.resolve("@repo/extension-sdk")));

export default defineNestRspackConfig({
  appDir: import.meta.dirname,
  entry: {
    main: "./src/main.ts",
    openapi: "./src/openapi.ts",
    // Run on the server with `docker exec`, through the supervisor (ADR 0061).
    "reset-password": "./src/reset-password.ts",
    // Started by the API, next to it, see src/projects/repository/formatter.ts.
    "format-worker": "./src/projects/repository/format-worker.ts",
  },
  copy: [
    // Applied at startup, see src/main.ts.
    { from: migrations, to: "migrations" },
    // What a new project starts from, see src/projects/repository/repository.service.ts.
    {
      from: generatorBase,
      to: "generator-base",
      ignore: ["**/node_modules/**", "**/.turbo/**", "**/dist/**", "**/.env"],
    },
    // What a project receives with its first extension, see src/extensions/project-extensions.service.ts.
    { from: extensionSdk, to: "extension-sdk", ignore: ["**/node_modules/**", "**/.turbo/**"] },
  ],
});
