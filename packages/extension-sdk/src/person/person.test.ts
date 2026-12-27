import { boolean, serial, snakeCase, text } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import type { InstalledExtension } from "../extension/installed";
import type { ExtensionHook } from "../hook/define-hook";
import { hook } from "../hook/hook";
import { error } from "../route/error";
import { column, tableType, users } from "../table";
import { testTables } from "../table/testing";
import { callAction } from "../testing";
import { action } from "./action";
import { actOn, extensionsOf } from "./run-person";
import { MAX_ACTION_NAME, MAX_LINE, MAX_LINES } from "./texts";

const clients = snakeCase.table("clients", {
  id: serial().primaryKey(),
  courriel: text(),
  bloque: boolean(),
});
const people = users.with({
  email: column("E-mail", text(), { unique: true }),
  blocked: column("Blocked", boolean(), { optional: true }),
});

let rows: unknown[][];
const db = drizzle(async () => ({ rows }));
const log = vi.fn();

const link = action("Create an access link", { on: people }, ({ row }) => {
  expectTypeOf(row.email).toEqualTypeOf<string | null>();
  if (row.blocked) throw error(409, "This account is blocked");
  return { status: "Link created", copy: `https://shop.example/${row.id}` };
});

const installed = (slug: string, ...hooks: ExtensionHook[]): InstalledExtension => ({
  slug,
  settings: {},
  hooks,
});
const about = (extensions: InstalledExtension[], timeoutMs?: number) =>
  extensionsOf({ id: "5", name: "Ada" }, extensions, { db }, log, { timeoutMs });
const run = (extensions: InstalledExtension[], asked: object = {}, id = "5") =>
  actOn(id, { extension: "acme--login", action: "create-an-access-link", ...asked }, extensions, {
    db,
  });

beforeEach(() => {
  log.mockReset();
  rows = [["5", null, "ada@example.com", false]];
  testTables({
    users: { table: clients, id: "id", columns: { email: "courriel", blocked: "bloque" } },
  });
});

describe("what the extensions know of a person", () => {
  it("is a line each, by key, with what each can do", async () => {
    const said = await about([
      installed(
        "acme--scope",
        hook.personStatus(({ person }) => ({ status: `Of ${person.name}` })),
      ),
      installed(
        "acme--notes",
        hook.personCreated(() => {}),
      ),
      installed("acme--login", link),
    ]);

    expect(said).toEqual([
      {
        extension: "acme--login",
        status: null,
        detail: null,
        failed: false,
        actions: [
          {
            key: "create-an-access-link",
            name: { en: "Create an access link", fr: "Create an access link" },
            allows: [],
            keeps: [],
          },
        ],
      },
      {
        extension: "acme--scope",
        status: { en: "Of Ada", fr: "Of Ada" },
        detail: null,
        failed: false,
        actions: [],
      },
    ]);
  });

  it("says which one failed or took too long, and shows the others", async () => {
    const said = await about(
      [
        installed(
          "acme--late",
          hook.personStatus(() => new Promise(() => {})),
        ),
        installed(
          "acme--broken",
          hook.personStatus(() => {
            throw new Error("no table");
          }),
        ),
        installed(
          "acme--ok",
          hook.personStatus(() => ({ status: "Fine" })),
        ),
      ],
      20,
    );

    expect(said.map(({ extension, failed }) => [extension, failed])).toEqual([
      ["acme--broken", true],
      ["acme--late", true],
      ["acme--ok", false],
    ]);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("cuts the texts of an author who writes too much", async () => {
    const long = action(
      "a".repeat(500),
      { on: people, allows: Array.from({ length: 20 }, () => "b".repeat(900)) },
      () => {},
    );
    const [said] = await about([installed("acme--login", long)]);

    expect(said?.actions[0]?.name.en).toHaveLength(MAX_ACTION_NAME);
    expect(said?.actions[0]?.allows).toHaveLength(MAX_LINES);
    expect(said?.actions[0]?.allows[0]?.fr).toHaveLength(MAX_LINE);
  });
});

describe("an action on a person", () => {
  const extensions = [installed("acme--login", link)];

  it("is given their row by the names of the extension, and gives what to copy", async () => {
    expect(await run(extensions)).toEqual({
      status: { en: "Link created", fr: "Link created" },
      detail: null,
      copy: "https://shop.example/5",
    });
  });

  it("gives the sentence of a refusal, and throws any other error", async () => {
    rows = [["5", null, "ada@example.com", true]];
    expect(await run(extensions)).toEqual({ refused: "This account is blocked" });

    const broken = action("Create an access link", { on: people }, () => {
      throw new Error("the database is down");
    });
    await expect(run([installed("acme--login", broken)])).rejects.toThrow("the database is down");
  });

  it.each([
    ["another extension", { extension: "acme--scope" }, "5"],
    ["an action it does not have", { action: "delete" }, "5"],
    ["an id of the wrong form", {}, "x' or 1=1"],
  ])("runs nothing for %s", async (_, asked, id) => {
    expect(await run(extensions, asked, id)).toBeUndefined();
  });

  it("is on the people alone: the id of a person means nothing in another table", () => {
    const groups = tableType("Groups", {
      unique: true,
      columns: { name: column("Name", text()) },
    });
    // @ts-expect-error -- a group is not one of the people
    expect(action("Rename", { on: groups }, () => {})).toMatchObject({ key: "rename" });
  });

  it("is called by a test as the application calls it", async () => {
    expect(await callAction(link, "5", { services: { db } })).toMatchObject({
      copy: "https://shop.example/5",
    });
    const other = hook.personCreated(() => {});
    expect(() => callAction(other, "5")).toThrow("not an action");
  });

  it("runs nothing for a person who is gone", async () => {
    rows = [];
    expect(await run(extensions)).toBeUndefined();
  });

  it("does not cut a value to copy, which would look right", async () => {
    const huge = action("Create an access link", { on: people }, () => ({
      copy: "x".repeat(5000),
    }));
    await expect(run([installed("acme--login", huge)])).rejects.toThrow("to copy");
  });
});
