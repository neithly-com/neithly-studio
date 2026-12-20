// piece:database
import { fileURLToPath } from "node:url";

// end piece:database
import { defineNestRspackConfig } from "@repo/rspack-config";

// piece:database
const migrations = fileURLToPath(new URL("../migrations", import.meta.resolve("@repo/db")));
// end piece:database

export default defineNestRspackConfig({
  appDir: import.meta.dirname,
  entry: {
    main: "./src/main.ts",
    openapi: "./src/openapi.ts",
    // piece:database
    migrate: "./src/migrate.ts",
    // end piece:database
  },
  // piece:database
  // Applied at startup, see src/server.ts, or by a deploy before it, see src/migrate.ts.
  copy: [{ from: migrations, to: "migrations" }],
  // end piece:database
});
