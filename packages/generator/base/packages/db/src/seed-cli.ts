// What `pnpm db:seed` runs, through scripts/seed.mjs.
import { createDb } from "./client";
import { dbEnv } from "./env";
import { loadSeed, ResetInProduction, TablesNotEmpty } from "./load-seed";

const db = createDb(dbEnv().DATABASE_URL);
try {
  await loadSeed(db, { reset: process.argv.includes("--reset") });
  console.log("The test data of src/seed.ts is written.");
} catch (error) {
  if (!(error instanceof TablesNotEmpty || error instanceof ResetInProduction)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
