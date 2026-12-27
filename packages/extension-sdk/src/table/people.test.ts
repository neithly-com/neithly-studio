import { boolean, serial, snakeCase, text } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it } from "vitest";

import { inOwnTable } from "../provider/people";
import { people } from "./people";
import { types } from "./project";
import { linked } from "./table-types";

// Who the application lets in, from the table of type Users of a project (ADR 0100).

const clients = snakeCase.table("clients", {
  id: serial().primaryKey(),
  firstName: text(),
  lastName: text(),
  bloque: boolean(),
  isBanned: boolean(),
  state: text(),
});

let sent: { sql: string; params: unknown[] }[];
let rows: unknown[][];
const db = drizzle(async (sql, params) => {
  sent.push({ sql, params });
  return { rows };
});

beforeEach(() => {
  sent = [];
  rows = [];
  types.users = linked(clients, {
    id: "id",
    name: ["firstName", "lastName"],
    columns: {
      "acme--login": { blocked: "bloque" },
      "acme--teams": { blocked: "isBanned" },
      "acme--audit": { blocked: "bloque" },
      // Not a yes or no: nothing says which of its values blocks.
      "acme--crm": { blocked: "state" },
      "acme--notes": {},
    },
  });
});

describe("the people of the table of type Users", () => {
  it("says which table and columns hold them, by their names in the database", () => {
    expect(people.table()).toEqual({
      name: "clients",
      id: "id",
      displayName: ["first_name", "last_name"],
      blocked: ["bloque", "is_banned"],
    });
    expect(inOwnTable(people)).toBe(true);
    delete types.users;
    expect(people.table()).toBeUndefined();
    expect(inOwnTable(people)).toBe(false);
  });

  it("leaves the people where they were while no extension asks for them", async () => {
    types.users = linked(clients, { id: "id", name: ["firstName"] });
    expect(people.table()).toBeUndefined();
    expect(inOwnTable(people)).toBe(false);
    expect(await people.find(db, "7")).toBeUndefined();
    expect(sent).toEqual([]);
    // One that asks for no column of it asks for it all the same.
    types.users = linked(clients, { id: "id", columns: { "acme--notes": {} } });
    expect(people.table()?.name).toBe("clients");
  });

  it("takes the ids of the extensions that work on that table only", () => {
    expect(people.isAskedBy("acme--notes")).toBe(true);
    expect(people.isAskedBy("acme--other")).toBe(false);
    expect(people.isAskedBy("constructor")).toBe(false);
  });

  it("reads a person as blocked when any linked column says so, an empty one saying no", async () => {
    rows = [["7", "Léa Morel", true]];
    expect(await people.find(db, "7")).toEqual({ id: "7", name: "Léa Morel", blocked: true });
    expect(sent[0]!.sql).toContain(
      'false or coalesce("clients"."bloque", false) or coalesce("clients"."is_banned", false)',
    );
    expect(sent[0]!.params).toEqual(["7"]);
  });

  it.each(["", "ada", "7; drop table clients", "7.5", "99999999999"])(
    "finds no one for %j, which is no identifier of the table, without a query",
    async (id) => {
      expect(await people.find(db, id)).toBeUndefined();
      expect(await people.block(db, id, true)).toBeUndefined();
      expect(sent).toEqual([]);
    },
  );

  it("blocks and lets in by every linked column, and gives no one for a row that is gone", async () => {
    expect(await people.block(db, "7", true)).toBeUndefined();
    expect(sent[0]!.sql).toMatch(/^update "clients" set "bloque" = \$1, "is_banned" = \$2 where/);
    expect(sent[0]!.params).toEqual([true, true, "7"]);
  });

  it("refuses to block where no column is linked, rather than say it did", async () => {
    types.users = linked(clients, { id: "id", columns: { "acme--login": {} } });
    await expect(people.block(db, "7", true)).rejects.toThrow("No column says who is blocked");
    expect(sent).toEqual([]);
  });
});
