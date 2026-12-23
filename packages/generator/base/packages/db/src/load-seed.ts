import { sql } from "drizzle-orm";

import { resetDatabase } from "./reset";
import { seed, type SeedDb } from "./seed";

/** The tables that already hold rows: the test data is written in empty ones. */
export class TablesNotEmpty extends Error {
  constructor(tables: string[]) {
    super(
      `${tables.join(", ")} already hold rows: nothing was written. ` +
        "`pnpm db:seed --reset` empties every table first.",
    );
    this.name = "TablesNotEmpty";
  }
}

/** `--reset` empties every table: never those of production. */
export class ResetInProduction extends Error {
  constructor() {
    super("`--reset` empties every table: it is refused under NODE_ENV=production.");
    this.name = "ResetInProduction";
  }
}

/**
 * `pnpm db:seed`: writes the test data of `seed` in empty tables, or in none of them. With
 * `reset`, empties them first, as « Réinitialiser la base » of the test mode does.
 */
export async function loadSeed(db: SeedDb, { reset = false }: { reset?: boolean } = {}) {
  if (reset) {
    if (process.env["NODE_ENV"] === "production") throw new ResetInProduction();
    await resetDatabase(db);
    return;
  }
  await db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ name: string }>(
      sql`select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname = 'public'`,
    );
    const filled: string[] = [];
    for (const { name } of rows) {
      const found = await tx.execute<{ one: number }>(
        sql.raw(`select 1 as one from ${name} limit 1`),
      );
      if (found.rows.length > 0) filled.push(name);
    }
    if (filled.length > 0) throw new TablesNotEmpty(filled);
    await seed(tx);
  });
}
