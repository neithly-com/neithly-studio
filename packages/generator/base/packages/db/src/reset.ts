import { sql } from "drizzle-orm";

import { seed, type SeedDb } from "./seed";

/**
 * What a reset meets while others use the database, and passes once tried again: a table dropped
 * between its listing and its truncate (undefined_table), or a deadlock with a run that writes.
 */
const PASSING = new Set(["42P01", "40P01"]);
const ATTEMPTS = 5;

// piece:engine
/**
 * The test mode's « Réinitialiser la base », in development only: empties every table of the
 * project and the runs, steps and emissions of the engine, but not what the code declares
 * (workflows, versions, events), then writes the test data of `seed`. In one transaction: a seed
 * that fails leaves the database as it was.
 */
// end piece:engine
// piece:!engine
/**
 * The test mode's « Réinitialiser la base », in development only: empties every table of the
 * project, then writes the test data of `seed`. In one transaction: a seed that fails leaves the
 * database as it was.
 */
// end piece:!engine
export async function resetDatabase(db: SeedDb) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await emptyAndSeed(db);
    } catch (error) {
      const { code } = (error as { cause?: { code?: string } }).cause ?? {};
      if (attempt === ATTEMPTS || !PASSING.has(code ?? "")) throw error;
    }
  }
}

function emptyAndSeed(db: SeedDb) {
  return db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ name: string }>(
      sql`select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname = 'public'`,
    );
    // piece:engine
    // The keys too: kept, a request sent again was answered with a row that is no longer there.
    const engine = ["wf.steps", "wf.runs", "wf.event_occurrences", "wf.idempotency_keys"];
    const tables = [...rows.map((row) => row.name), ...engine];
    // end piece:engine
    // piece:!engine
    const tables = rows.map((row) => row.name);
    // A project whose tables are all gone has nothing to empty.
    if (tables.length > 0)
      // end piece:!engine
      await tx.execute(sql.raw(`truncate ${tables.join(", ")} restart identity cascade`));
    await seed(tx);
  });
}
