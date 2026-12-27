import { boolean, integer, serial, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it } from "vitest";

import { AmbiguousRow, column, type Db, NotLinked, self, tableType, users } from "./index";
import { types } from "./project";
import { linked } from "./table-types";

// The tables of a project, matched to what extensions ask for (ADR 0100): the queries made with the
// columns of the project, from the names of the extension.

const clients = snakeCase.table("clients", {
  id: uuid().primaryKey(),
  firstName: text(),
  lastName: text(),
  courriel: text().unique(),
  bloque: boolean(),
  teamId: integer(),
});
const teams = snakeCase.table("teams", {
  id: serial().primaryKey(),
  title: text(),
  parentId: integer(),
  room: text(),
});
const ID = "01a1c9f4-2e18-7a3b-9c41-6d2f8e0b1a57";
const ACME = "acme--login";

const people = users.with(
  {
    email: column("E-mail", text(), { unique: true, ignoreCase: true }),
    code: column("Code", text(), { unique: true, optional: true }),
    blocked: column("Blocked account", boolean(), { optional: true }),
  },
  ACME,
);
const groups = tableType(
  "Groups",
  {
    unique: true,
    columns: {
      label: column("Name", text()),
      parent: column("Parent group", self(), { optional: true }),
    },
  },
  "acme--teams:groups",
);
const owned = tableType(
  "Belongs to a person",
  { unique: false, columns: { owner: column("Owner", people.link()) } },
  "acme--teams:owned",
);

/** The queries sent, and the rows the next one gives. */
let sent: { sql: string; params: unknown[] }[];
let rows: unknown[][];
const db = drizzle(async (sql, params) => {
  sent.push({ sql, params });
  return { rows };
}) as unknown as Db;

beforeEach(() => {
  sent = [];
  rows = [];
  for (const type of Object.keys(types)) delete types[type as "users"];
  types.users = linked(clients, {
    id: "id",
    name: ["firstName", "lastName"],
    columns: { [ACME]: { email: "courriel", blocked: "bloque" } },
  });
});

describe("the people of the project", () => {
  it("finds one by the column the project linked, whatever the case, under the names asked for", async () => {
    rows = [[ID, "Léa Morel", "Lea@x.fr", false]];

    expect(await people.find(db, { email: "lea@x.fr" })).toEqual({
      id: ID,
      name: "Léa Morel",
      email: "Lea@x.fr",
      blocked: false,
    });
    expect(sent[0]!.sql).toContain(`where lower("clients"."courriel") = lower($1) limit $2`);
    expect(sent[0]!.params).toEqual(["lea@x.fr", 2]);
  });

  it("never picks one of two rows", async () => {
    rows = [
      [ID, null, "Lea@x.fr", false],
      [ID, null, "lea@x.fr", false],
    ];

    await expect(people.find(db, { email: "lea@x.fr" })).rejects.toThrow(AmbiguousRow);
  });

  it.each([
    [{}],
    [{ id: undefined }],
    [{ email: undefined }],
    [{ email: null }],
    [{ id: ID, email: "lea@x.fr" }],
    [{ blocked: true }],
    [{ courriel: "lea@x.fr" }],
    [{ toString: "x" }],
  ])("asks nothing of the database for %j, which names nobody", async (by) => {
    await expect(people.find(db, by as never)).rejects.toThrow(TypeError);
    expect(sent).toEqual([]);
  });

  it("takes an id of the wrong form for that of nobody, before the database fails on it", async () => {
    expect(await people.find(db, { id: "42" })).toBeUndefined();
    expect(await people.update(db, "42", { email: "a@x.fr" })).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("refuses to read or write by an optional column linked to nothing", async () => {
    expect(people.has("code")).toBe(false);
    expect(people.columns.code).toBeUndefined();
    await expect(people.find(db, { code: "A1" })).rejects.toThrow(NotLinked);
    await expect(people.list(db, { where: { code: "A1" }, limit: 5 })).rejects.toThrow(NotLinked);
    await expect(people.update(db, ID, { code: "A1" })).rejects.toThrow(
      "Code is linked to no column of clients",
    );
    expect(sent).toEqual([]);
  });

  it("lists by values, null included, and refuses one left undefined", async () => {
    await people.list(db, { where: { blocked: true, email: null }, limit: 5 });

    expect(sent[0]!.sql).toContain(
      `where (("clients"."bloque" = $1) and ("clients"."courriel" is null)) order by "clients"."id" limit $2`,
    );
    await expect(
      people.list(db, { where: { blocked: undefined } as never, limit: 5 }),
    ).rejects.toThrow("blocked is undefined");
  });

  it("writes only the columns given, by the names of the project", async () => {
    await people.update(db, ID, { blocked: true });

    expect(sent[0]!.sql).toMatch(/^update "clients" set "bloque" = \$1 where "clients"."id" = \$2/);
    expect(sent[0]!.params).toEqual([true, ID]);
    await expect(people.update(db, ID, {})).rejects.toThrow(TypeError);
  });

  it("refuses to read a column it requires and the project linked to nothing", async () => {
    types.users = linked(clients, { id: "id" });

    await expect(people.find(db, { id: ID })).rejects.toThrow(
      "E-mail is linked to no column of clients",
    );
    expect(() => people.columns).toThrow(NotLinked);
    expect(sent).toEqual([]);
  });

  it("puts a name together from columns that are not text", async () => {
    types.users = linked(clients, {
      id: "id",
      name: ["firstName", "teamId"],
      columns: { [ACME]: { email: "courriel" } },
    });
    await people.list(db, { limit: 5 });

    expect(sent[0]!.sql).toContain(`nullif(trim("clients"."team_id"::text), '')`);
  });

  it("says which type is missing in a project that gave it to no table", async () => {
    delete types.users;

    await expect(people.find(db, { id: ID })).rejects.toThrow(
      "No table of the project has the type Users",
    );
  });
});

describe("a column that points at a row, by a value of the wrong form", () => {
  beforeEach(() => {
    types["acme--teams:groups"] = [
      linked(teams, {
        id: "id",
        columns: { "acme--teams": { label: "title", parent: "parentId" } },
      }),
    ];
  });

  it("is that of no row, before the database fails on it", async () => {
    await groups.list(db, { where: { parent: "abc" }, limit: 5 });

    expect(sent[0]!.sql).toContain("where false order by");
    expect(sent[0]!.params).toEqual([5]);
  });

  it("is not written", async () => {
    await expect(groups.update(db, "7", { parent: "abc" })).rejects.toThrow(
      "parent is not an identifier",
    );
    expect(sent).toEqual([]);
    await groups.update(db, "7", { parent: "8" });
    await groups.update(db, "7", { parent: null });
    expect(sent.map((each) => each.params)).toEqual([
      ["8", "7"],
      [null, "7"],
    ]);
  });
});

describe("a type an extension brings", () => {
  const teamsLinked = () =>
    linked(teams, {
      id: "id",
      columns: {
        "acme--teams": { label: "title", parent: "parentId" },
        "acme--chat": { channel: "room" },
      },
    });

  it("gives the ids as texts, that of its parent too", async () => {
    types["acme--teams:groups"] = [teamsLinked()];
    rows = [["2", "Lille", "1"]];

    expect(await groups.find(db, { id: "2" })).toEqual({ id: "2", label: "Lille", parent: "1" });
    expect(sent[0]!.sql).toContain(`"parent_id"::text`);
  });

  it("lends its table to another extension, each reading the columns linked for it", async () => {
    types["acme--teams:groups"] = [teamsLinked()];
    const channels = groups.with(
      { channel: column("Channel", text(), { optional: true }) },
      "acme--chat",
    );
    rows = [["2", "Lille", null, "#lille"]];

    expect(await channels.find(db, { id: "2" })).toMatchObject({
      label: "Lille",
      channel: "#lille",
    });
  });

  it("is refused on two tables when it is for one", async () => {
    types["acme--teams:groups"] = [teamsLinked(), teamsLinked()];

    await expect(groups.find(db, { id: "2" })).rejects.toThrow("Groups is a type for one table");
  });

  it("gives each of its tables when it is for several, and none for none", async () => {
    expect(owned.tables()).toEqual([]);

    const orders = snakeCase.table("orders", { id: serial().primaryKey(), clientId: uuid() });
    types["acme--teams:owned"] = [
      linked(orders, { id: "id", columns: { "acme--teams": { owner: "clientId" } } }),
    ];
    const [first] = owned.tables();
    await first!.list(db, { where: { owner: ID }, limit: 5 });

    expect(first!.tableName).toBe("orders");
    expect(sent[0]!.sql).toContain(`where "orders"."client_id" = $1`);
  });
});
