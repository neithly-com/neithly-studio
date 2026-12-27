import { describe, expect, it } from "vitest";

import { tableNeedsOf } from "./table-needs";
import { blocked, email, FILES, GROUPS, PEOPLE } from "./table-needs.fixture";

/** The problems of one `users.with` with that column. */
const asked = (column: string) =>
  tableNeedsOf({
    "src/people.ts": `import { column, self, users } from "@neithly-com/sdk/table";
import { boolean, jsonb, text } from "drizzle-orm/pg-core";
export const people = users.with({ email: ${column} });`,
  }).problems;

describe("what an extension asks of the tables of a project", () => {
  it("says each column with its label, its kind and its options, and what it points at", () => {
    expect(tableNeedsOf(FILES)).toEqual({
      users: [{ file: "src/people.ts", columns: [email, blocked] }],
      types: [
        {
          file: "src/types/groups.type.ts",
          label: "Groups",
          unique: true,
          columns: [
            { name: "name", label: "Name", kind: "text" },
            { name: "parent", label: "Parent group", kind: "link", to: "self", optional: true },
            { name: "owner", label: "Owner", kind: "link", to: "users" },
          ],
        },
      ],
      problems: [],
    });
  });

  it("follows the names a file imports, and takes no method of another object for one", () => {
    const text = `import { column as ask, users as accounts } from "@neithly-com/sdk/table";
import { text as string } from "drizzle-orm/pg-core";
export const people = accounts.with({ email: ask("E-mail", string()) });
export const rows = (db, users) => db.with(users).select();
`;
    expect(tableNeedsOf({ "src/a.ts": text })).toEqual({
      users: [{ file: "src/a.ts", columns: [{ name: "email", label: "E-mail", kind: "text" }] }],
      types: [],
      problems: [],
    });
  });

  it("asks for the table of people with no column of it", () => {
    const text = `import { users } from "@neithly-com/sdk/table";\nexport const people = users.with({});`;
    expect(tableNeedsOf({ "src/a.ts": text }).users).toEqual([{ file: "src/a.ts", columns: [] }]);
  });

  it.each([
    ["column(LABEL, text())", "its label as a string"],
    ['column("E-mail", text().notNull())', "with nothing after it"],
    ['column("E-mail", jsonb())', "write one of boolean()"],
    ['column("E-mail", others.link())', "write one of boolean()"],
    ['column("E-mail", text(), { optional: isOptional })', "each true or left out"],
    ['column("E-mail", text(), { required: true })', "each true or left out"],
    ['column("E-mail", text(), options)', "each true or left out"],
    ['column("Blocked", boolean(), { ignoreCase: true })', "ignoreCase is for a text"],
    ["shared.email", "is written column("],
  ])("refuses %s, with how to write it", (column, said) => {
    expect(asked(column)).toEqual([expect.stringContaining(said)]);
  });

  it("refuses columns that are not written there, or asked of another table", () => {
    const from = `import { column, users } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";\n`;
    expect(tableNeedsOf({ "src/a.ts": `${from}users.with(needs);` }).problems).toEqual([
      "src/a.ts: the columns it asks for are not written there as { name: column(…) }",
    ]);
    const others = `${from}const teams = groups.with({ room: column("Room", text()) });`;
    expect(tableNeedsOf({ "src/a.ts": others }).problems).toEqual([
      expect.stringContaining("only users.with can be asked for columns"),
    ]);
  });

  it.each([
    ['import * as t from "@neithly-com/sdk/table";\nt.users.with({});', "whole or hands it on"],
    ['export { users } from "@neithly-com/sdk/table";', "whole or hands it on"],
    ['import { users } from "@neithly-com/sdk/table";\nusers.with<{}>({});', "users.with({ … })"],
    ['import { users } from "@neithly-com/sdk/table";\nexport { users };', "users.with({ … })"],
    [
      'import { tableType } from "@neithly-com/sdk/table";\nconst t = tableType;',
      "are only called",
    ],
  ])("refuses to ask in a way it does not read: %s", (text, said) => {
    expect(tableNeedsOf({ "src/a.ts": text }).problems).toEqual([expect.stringContaining(said)]);
  });

  it("takes another thing of the same name for what it is", () => {
    const text = `import { users } from "@neithly-com/sdk/table";
export const people = users.with({});
type Page = { users?: string[] };
class Api { users() { const users = this.all.users; } }`;
    expect(tableNeedsOf({ "src/a.ts": text }).problems).toEqual([]);
  });

  it("refuses a table that points at a person through a file that hands them on", () => {
    const from = (file: string) => ({
      "src/people.ts": PEOPLE,
      "src/index.ts": 'export { people } from "./people";',
      "src/a.table.ts": `import { people } from "${file}";\nexport const a = { owner: people.link() };`,
    });
    expect(tableNeedsOf(from("./people")).problems).toEqual([]);
    expect(tableNeedsOf(from("./index")).problems).toEqual([
      "src/a.table.ts: import people from the file that makes it, not from one that hands it on",
    ]);
  });

  it("refuses one name asked in two ways, and takes it asked twice the same", () => {
    const other = PEOPLE.replace("ignoreCase: true", "optional: true");
    expect(tableNeedsOf({ "src/a.ts": PEOPLE, "src/b.ts": PEOPLE }).problems).toEqual([]);
    expect(tableNeedsOf({ "src/a.ts": PEOPLE, "src/b.ts": other }).problems).toEqual([
      "src/b.ts: email is asked otherwise in src/a.ts: share one users.with",
    ]);
  });

  it("refuses a type out of its file, two of one name, and one that does not say for how many", () => {
    const where = "a type of a table is alone in a file named after it";
    expect(tableNeedsOf({ "src/groups.ts": GROUPS }).problems).toContainEqual(
      expect.stringContaining(where),
    );
    const twice = { "src/a/groups.type.ts": GROUPS, "src/b/groups.type.ts": GROUPS };
    expect(tableNeedsOf({ ...twice, "src/people.ts": PEOPLE }).problems).toEqual([
      "src/b/groups.type.ts and src/a/groups.type.ts would be one type: give one another name",
    ]);
    const open = { ...FILES, "src/types/groups.type.ts": GROUPS.replace("unique: true,", "") };
    expect(tableNeedsOf(open).problems).toEqual([
      expect.stringContaining("unique as true or false"),
    ]);
  });
});
