import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { AskedColumn } from "./match-columns";
import { matchTables } from "./match-tables";
import { TABLE_TYPES_PATH } from "./table-types";

const SCHEMA = "packages/db/src/schema.ts";
const CLIENTS = "packages/db/src/tables/clients.table.ts";
const TEAMS = "packages/db/src/tables/teams.table.ts";

const ask = (name: string, kind: string, more: Partial<AskedColumn> = {}): AskedColumn => ({
  name,
  label: name,
  kind,
  ...more,
});

describe("the project check-project runs", () => {
  const written = (name: string) =>
    readFileSync(
      new URL(`../../generator/fixtures/witness-tables/project/${name}`, import.meta.url),
      "utf8",
    );
  /** As the formatter of a project leaves it or not: on one line, with no comma before a bracket. */
  const flat = (text: string | undefined) =>
    text?.replaceAll(/\s+/g, "").replaceAll(/,(?=[)}\]])/g, "");

  it("has its tables matched as the tool writes it", () => {
    const before = written("clients.table.ts")
      .replace(/,\s*\(table\) => \[.*?\],\s*\)/s, ")")
      .replace('import { sql } from "drizzle-orm";\n', "")
      .replace(", uniqueIndex", "");
    const result = matchTables(
      [
        [SCHEMA, ""],
        [CLIENTS, before],
        [TEAMS, written("teams.table.ts")],
      ],
      [
        {
          type: "users",
          label: "Users",
          unique: true,
          table: { name: "clients" },
          name: ["prenom", "nom"],
          asked: [
            {
              extension: "nocode--teams",
              columns: [
                ask("email", "text", { unique: true, ignoreCase: true }),
                ask("blocked", "boolean", { optional: true }),
              ],
              answers: { email: { column: "courriel" }, blocked: { column: "bloque" } },
            },
          ],
        },
        {
          type: "nocode--teams:groups",
          label: "Groups",
          unique: true,
          table: { name: "teams" },
          asked: [
            {
              extension: "nocode--teams",
              columns: [ask("label", "text")],
              answers: { label: { column: "libelle" } },
            },
          ],
        },
      ],
    );
    expect(result.problems).toEqual([]);
    const of = (path: string) => result.files.find((file) => file.path === path)?.text;
    expect(flat(of(TABLE_TYPES_PATH))).toBe(flat(written("table-types.ts")));
    expect(flat(of(CLIENTS))).toBe(flat(written("clients.table.ts")));
  });
});
