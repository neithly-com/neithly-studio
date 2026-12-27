import { serial, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it } from "vitest";

import { column, type Db, tableType, users } from "./index";
import { types } from "./project";
import { linked } from "./table-types";

// A type an extension can do without (ADR 0100): the code reads `undefined` for a project with no
// table of it, and the table as any other for one that has it.

const PERSON = "01a1c9f4-2e18-7a3b-9c41-6d2f8e0b1a57";
const memberships = snakeCase.table("memberships", {
  id: serial().primaryKey(),
  personId: uuid(),
  groupId: serial(),
});

const people = users.with({ email: column("E-mail", text(), { unique: true }) }, "acme--teams");
const optionalMemberships = tableType(
  "Memberships",
  { unique: true, optional: true, columns: { person: column("Person", people.link()) } },
  "acme--teams:memberships",
);

let sent: { sql: string; params: unknown[] }[];
let rows: unknown[][];
const db = drizzle(async (sql, params) => {
  sent.push({ sql, params });
  return { rows };
}) as unknown as Db;
const given = () =>
  linked(memberships, { id: "id", columns: { "acme--teams": { person: "personId" } } });

beforeEach(() => {
  sent = [];
  rows = [];
  for (const type of Object.keys(types)) delete types[type as "users"];
});

describe("a type an extension can do without", () => {
  it("gives no rows when no table of the project has it", () => {
    expect(optionalMemberships.table()).toBeUndefined();
  });

  it("gives the rows of the table that has it, under the names asked for, its links as texts", async () => {
    types["acme--teams:memberships"] = [given()];
    rows = [["3", PERSON]];

    const found = optionalMemberships.table();
    expect(await found?.find(db, { id: "3" })).toEqual({ id: "3", person: PERSON });
    expect(sent[0]?.sql).toContain(`"person_id"::text`);
    await found?.list(db, { where: { person: PERSON }, limit: 5 });
    expect(sent[1]?.sql).toContain(`where "memberships"."person_id" = $1`);
    await found?.update(db, "3", { person: PERSON });
    expect(sent[2]?.sql).toContain(`update "memberships"`);
  });

  it("is refused on two tables, as a type for one", () => {
    types["acme--teams:memberships"] = [given(), given()];

    expect(() => optionalMemberships.table()).toThrow("Memberships is a type for one table");
  });
});
