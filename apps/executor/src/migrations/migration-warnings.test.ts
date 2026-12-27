import { describe, expect, it } from "vitest";

import { engineDrops, migrationWarnings, warningLines } from "#src/migrations/migration-warnings";

const PATH = "packages/db/migrations/20261214120000_reference/migration.sql";
/** Statements as drizzle-kit 1.0 RC's `generate` writes them, a breakpoint between two. */
const migration = (...statements: string[]) => statements.join("\n--> statement-breakpoint\n");

describe("the warnings of a migration (test of 2026-12-14, J33)", () => {
  it("find a column added NOT NULL with nothing to fill the rows there", () => {
    expect(
      migrationWarnings(
        PATH,
        migration('ALTER TABLE "chantiers" ADD COLUMN "reference" text NOT NULL;'),
      ),
    ).toEqual([
      { kind: "not_null_without_default", path: PATH, table: "chantiers", column: "reference" },
    ]);
    // A primary key needs a value on each row too.
    expect(
      migrationWarnings(PATH, migration('ALTER TABLE "lots" ADD COLUMN "code" text PRIMARY KEY;')),
    ).toEqual([{ kind: "not_null_without_default", path: PATH, table: "lots", column: "code" }]);
  });

  it("let a column added pass when its rows get a value or need none", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "chantiers" ADD COLUMN "note" text;',
          'ALTER TABLE "chantiers" ADD COLUMN "etat" text DEFAULT \'ouvert\' NOT NULL;',
          'ALTER TABLE "chantiers" ADD COLUMN "cree_le" timestamp DEFAULT now() NOT NULL;',
          'ALTER TABLE "chantiers" ADD COLUMN "numero" integer GENERATED ALWAYS AS IDENTITY (sequence name "chantiers_numero_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);',
          'ALTER TABLE "chantiers" ADD COLUMN "rang" serial;',
          'ALTER TABLE "chantiers" ADD COLUMN "total" integer GENERATED ALWAYS AS (1) STORED NOT NULL;',
        ),
      ),
    ).toEqual([]);
  });

  it("find NOT NULL set, a type changed, a column or a table dropped", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "chantiers" ALTER COLUMN "client" SET NOT NULL;',
          'ALTER TABLE "chantiers" ALTER COLUMN "surface" SET DATA TYPE integer USING "surface"::integer;',
          'ALTER TABLE "taches" DROP COLUMN "ancienne";',
          'DROP TABLE "brouillons";',
        ),
      ),
    ).toEqual([
      { kind: "set_not_null", path: PATH, table: "chantiers", column: "client" },
      { kind: "type_change", path: PATH, table: "chantiers", column: "surface" },
      { kind: "drop_column", path: PATH, table: "taches", column: "ancienne" },
      { kind: "drop_table", path: PATH, table: "brouillons" },
    ]);
  });

  it("find a schema dropped, the workflow engine's above all (H8)", () => {
    const warnings = migrationWarnings(
      PATH,
      migration(
        'ALTER TABLE "wf"."events" DROP CONSTRAINT "events_run_fk";',
        'DROP TABLE "wf"."events" CASCADE;',
        'DROP SCHEMA "wf" CASCADE;',
        'DROP SCHEMA IF EXISTS "extra";',
      ),
    );
    expect(warnings).toEqual([
      { kind: "drop_table", path: PATH, table: "events" },
      { kind: "drop_schema", path: PATH, table: "wf" },
      { kind: "drop_schema", path: PATH, table: "extra" },
    ]);
    expect(warningLines(warnings.slice(1))).toContain(
      "wf: schema dropped, with all the tables of the workflow engine",
    );
  });

  it("name the table without its schema, and the same change once", () => {
    // An enum made again: the column goes to text, then back to the enum.
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "wf"."runs" ALTER COLUMN "status" SET DATA TYPE text;',
          'DROP TYPE "wf"."status";',
          "CREATE TYPE \"wf\".\"status\" AS ENUM('running', 'done');",
          'ALTER TABLE "wf"."runs" ALTER COLUMN "status" SET DATA TYPE "wf"."status" USING "status"::"wf"."status";',
        ),
      ),
    ).toEqual([{ kind: "type_change", path: PATH, table: "runs", column: "status" }]);
  });

  it("say nothing of the rest: tables made, columns made nullable, defaults, indexes, comments", () => {
    expect(
      migrationWarnings(
        PATH,
        [
          '-- DROP TABLE "oublie";',
          migration(
            'CREATE TABLE "chantiers" (\n\t"id" uuid PRIMARY KEY,\n\t"nom" text NOT NULL\n);',
            'ALTER TABLE "chantiers" ALTER COLUMN "nom" DROP NOT NULL;',
            'ALTER TABLE "chantiers" ALTER COLUMN "nom" SET DEFAULT \'sans nom\';',
            'CREATE INDEX "chantiers_nom_index" ON "chantiers" ("nom");',
            'ALTER TABLE "chantiers" RENAME COLUMN "nom" TO "titre";',
          ),
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("are said in the output of the commit step, one line each", () => {
    const warnings = migrationWarnings(
      PATH,
      migration(
        'ALTER TABLE "chantiers" ADD COLUMN "reference" text NOT NULL;',
        'DROP TABLE "brouillons";',
      ),
    );
    expect(warningLines(warnings)).toBe(
      "Check before it is deployed:\n" +
        '  chantiers.reference: NOT NULL without a default, which fails when "chantiers" has rows\n' +
        "  brouillons: dropped, with its rows\n",
    );
    expect(warningLines([])).toBe("");
  });
});

// The constraints of a column written from its popover (gardening test of 2026-12-13, J23): the
// rows already there may break them, and the migration then fails on that table.
describe("the warnings of a migration: a constraint added (J23)", () => {
  it("find a check or a unique constraint added to a table already there", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "heures" ADD CONSTRAINT "heures_min" CHECK ("heures"."heures" >= 0);',
          'ALTER TABLE "heures" ADD CONSTRAINT "heures_code_unique" UNIQUE("code");',
          'ALTER TABLE "heures" ADD CONSTRAINT "heures_jour_unique" UNIQUE NULLS NOT DISTINCT("jour");',
        ),
      ),
    ).toEqual([
      { kind: "add_check", path: PATH, table: "heures", constraint: "heures_min" },
      {
        kind: "add_unique",
        path: PATH,
        table: "heures",
        column: "code",
        constraint: "heures_code_unique",
      },
      {
        kind: "add_unique",
        path: PATH,
        table: "heures",
        column: "jour",
        constraint: "heures_jour_unique",
      },
    ]);
  });

  it("let pass a table made with its checks, and a column added empty made unique", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          'CREATE TABLE "heures" (\n\t"id" uuid PRIMARY KEY,\n\t"heures" numeric NOT NULL,\n\tCONSTRAINT "heures_min" CHECK ("heures"."heures" >= 0)\n);',
          'ALTER TABLE "chantiers" ADD COLUMN "reference" text;',
          'ALTER TABLE "chantiers" ADD CONSTRAINT "chantiers_reference_unique" UNIQUE("reference");',
        ),
      ),
    ).toEqual([]);
    // With a default, each row gets the same value: two rows are enough to break it.
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "chantiers" ADD COLUMN "etat" text DEFAULT \'ouvert\';',
          'ALTER TABLE "chantiers" ADD CONSTRAINT "chantiers_etat_unique" UNIQUE("etat");',
        ),
      ),
    ).toEqual([
      {
        kind: "add_unique",
        path: PATH,
        table: "chantiers",
        column: "etat",
        constraint: "chantiers_etat_unique",
      },
    ]);
    // Nulls that are not distinct: two rows of it are two the same.
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "chantiers" ADD COLUMN "code" text;',
          'ALTER TABLE "chantiers" ADD CONSTRAINT "chantiers_code_unique" UNIQUE NULLS NOT DISTINCT("code");',
        ),
      ),
    ).toEqual([
      {
        kind: "add_unique",
        path: PATH,
        table: "chantiers",
        column: "code",
        constraint: "chantiers_code_unique",
      },
    ]);
  });

  it("are said in the output of the commit step, the check by its name", () => {
    const warnings = migrationWarnings(
      PATH,
      migration(
        'ALTER TABLE "heures" ADD CONSTRAINT "heures_min" CHECK ("heures"."heures" >= 0);',
        'ALTER TABLE "heures" ADD CONSTRAINT "heures_code_unique" UNIQUE("code");',
      ),
    );
    expect(warningLines(warnings)).toBe(
      "Check before it is deployed:\n" +
        '  heures: check "heures_min" added, which fails when a row of "heures" breaks it\n' +
        '  heures.code: made unique, which fails when two rows of "heures" share a value\n',
    );
  });

  it("say the rows a migration rewrites, which other environments run on their own rows (H4)", () => {
    const warnings = migrationWarnings(
      PATH,
      migration(
        'UPDATE "clients" SET "phone" = \'unknown\' WHERE "phone" IS NULL;',
        'UPDATE "orders" SET "client_id" = NULL WHERE "client_id" IS NOT NULL;',
      ),
    );
    expect(warnings).toEqual([
      { kind: "rows_rewritten", path: PATH, table: "clients", column: "phone" },
      { kind: "rows_rewritten", path: PATH, table: "orders", column: "client_id" },
    ]);
    expect(warningLines(warnings)).toContain("other environments run it on their own rows");
  });
});

describe("engineDrops", () => {
  it("finds the statements that remove the workflow engine, and none other", () => {
    const sql = [
      'ALTER TABLE "wf"."runs" DROP COLUMN "note";',
      'DROP TABLE "wf"."runs" CASCADE;',
      'DROP TABLE "orders";',
      'DROP SCHEMA IF EXISTS "wf" CASCADE;',
      'DROP SCHEMA "extra";',
    ].join("\n--> statement-breakpoint\n");
    expect(engineDrops(sql)).toEqual([
      'DROP TABLE "wf"."runs" CASCADE',
      'DROP SCHEMA IF EXISTS "wf" CASCADE',
    ]);
  });
});

// A migration a person wrote, or pushed from Git, does not look like drizzle-kit's (audit of
// 2026-12-27): the same losses must be seen, and what cannot be read must be said, not skipped.
describe("the warnings of a migration written by hand", () => {
  it("find the losses with bare names, ONLY, IF EXISTS and several actions in one statement", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          "ALTER TABLE orders DROP COLUMN total;",
          'ALTER TABLE ONLY "orders" DROP COLUMN "note";',
          "ALTER TABLE IF EXISTS public.orders ADD COLUMN ref text NOT NULL, DROP COLUMN old;",
          "ALTER TABLE orders ALTER COLUMN qty TYPE integer USING qty::integer;",
          "drop table if exists drafts, public.tests cascade;",
        ),
      ),
    ).toEqual([
      { kind: "drop_column", path: PATH, table: "orders", column: "total" },
      { kind: "drop_column", path: PATH, table: "orders", column: "note" },
      { kind: "not_null_without_default", path: PATH, table: "orders", column: "ref" },
      { kind: "drop_column", path: PATH, table: "orders", column: "old" },
      { kind: "type_change", path: PATH, table: "orders", column: "qty" },
      { kind: "drop_table", path: PATH, table: "drafts" },
      { kind: "drop_table", path: PATH, table: "tests" },
    ]);
  });

  it("find the rows removed with the table kept", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          'TRUNCATE TABLE "orders";',
          "truncate orders, lines restart identity;",
          'DELETE FROM "orders" WHERE total = 0;',
        ),
      ),
    ).toEqual([
      { kind: "rows_deleted", path: PATH, table: "orders" },
      { kind: "rows_deleted", path: PATH, table: "lines" },
    ]);
  });

  it("say a statement it cannot read as hand-written, a DO block with its semicolons included", () => {
    const warnings = migrationWarnings(
      PATH,
      [
        'DO $$ BEGIN DROP TABLE "orders"; DELETE FROM "lines"; END $$;',
        "EXECUTE 'drop table orders';",
        "SELECT cleanup();",
        "SELECT 1;",
        'CREATE INDEX "orders_total" ON "orders" ("total");',
      ].join("\n"),
    );
    expect(warnings).toEqual([
      { kind: "hand_written", path: PATH, table: "DO" },
      { kind: "hand_written", path: PATH, table: "EXECUTE" },
      { kind: "hand_written", path: PATH, table: "SELECT" },
    ]);
  });

  it("read a name with a semicolon or a comma in a string or between quotes as one", () => {
    expect(
      migrationWarnings(
        PATH,
        migration(
          'ALTER TABLE "a" ALTER COLUMN "x" SET DEFAULT \'a;b\', ALTER COLUMN "y" SET DEFAULT \'c,d\';',
          'ALTER TABLE "a;b" DROP COLUMN "c,d";',
        ),
      ),
    ).toEqual([{ kind: "drop_column", path: PATH, table: "a;b", column: "c,d" }]);
  });
});

describe("the comments of a migration written by hand", () => {
  it("are not statements, and an apostrophe in one hides nothing after it", () => {
    expect(
      migrationWarnings(
        PATH,
        [
          'CREATE INDEX "a" ON "orders" ("total"); -- done, it\'s fast',
          "/* a note, with a ' and a ; */ TRUNCATE orders; -- it's gone",
          "DROP TABLE drafts; /* last */",
        ].join("\n"),
      ),
    ).toEqual([
      { kind: "rows_deleted", path: PATH, table: "orders" },
      { kind: "drop_table", path: PATH, table: "drafts" },
    ]);
  });

  it("keep their text when it is in a string", () => {
    expect(
      migrationWarnings(PATH, "INSERT INTO t (a) VALUES ('-- not a comment'); DROP TABLE t;"),
    ).toEqual([{ kind: "drop_table", path: PATH, table: "t" }]);
  });
});

describe("the statements that remove the workflow engine, however they are written", () => {
  it.each([
    'DROP SCHEMA "wf" CASCADE;',
    "DROP SCHEMA wf CASCADE;",
    "drop schema if exists wf;",
    "DROP TABLE wf.runs;",
    'TRUNCATE "wf"."runs";',
    'DELETE FROM "wf"."runs";',
    'ALTER SCHEMA "wf" RENAME TO old;',
    'DO $$ BEGIN DROP TABLE "wf"."runs"; END $$;',
    "EXECUTE 'truncate wf.runs';",
    "DROP TABLE wf/**/.runs;",
    'ALTER TABLE "wf"."runs" SET SCHEMA public;',
    "ALTER TABLE wf.runs RENAME TO old_runs;",
    "SET search_path = wf, public;",
  ])("refuse %s", (sql) => {
    expect(engineDrops(sql)).toHaveLength(1);
  });

  it("let the rest of a migration pass", () => {
    expect(
      engineDrops(
        migration(
          'ALTER TABLE "wf"."runs" ADD COLUMN "tag" text;',
          'ALTER TABLE "orders" DROP COLUMN "wf";',
          'DROP TABLE "orders";',
          'DROP SCHEMA "wf_old";',
          'DELETE FROM "wfs";',
        ),
      ),
    ).toEqual([]);
  });
});
