import { describe, expect, it } from "vitest";

import { linkedNames, withTypeKeys } from "./type-keys";

const PEOPLE = `import { column, users } from "@neithly-com/sdk/table";
import { boolean, text } from "drizzle-orm/pg-core";

export const people = users.with({
  // The address they sign in with.
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column('Blocked account', boolean(), { optional: true }),
});
`;
const GROUPS = `import { column, self, tableType } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";

import { people } from "../people";

export const groups = tableType("Groups", {
  unique: true,
  columns: {
    name: column("Name", text()),
    parent: column("Parent group", self(), { optional: true }),
    owner: column("Owner", people.link()),
  },
});
`;
const FILES = { "src/people.ts": PEOPLE, "src/types/groups.type.ts": GROUPS };

describe("the key of the extension in its files", () => {
  it("is written after what each file asks, and nothing else changes", () => {
    expect(withTypeKeys("src/people.ts", PEOPLE, "acme--login")).toBe(
      PEOPLE.replace("\n});", '\n}, "acme--login");'),
    );
    expect(withTypeKeys("src/types/groups.type.ts", GROUPS, "acme--teams")).toBe(
      GROUPS.replace("\n});", '\n}, "acme--teams:groups");'),
    );
  });

  it("takes the place of one its author wrote: an extension reads its own columns", () => {
    const other = PEOPLE.replace("\n});", '\n}, "neithly-com--basic-auth");');
    expect(withTypeKeys("src/people.ts", other, "acme--login")).toBe(
      PEOPLE.replace("\n});", '\n}, "acme--login");'),
    );
  });

  it("leaves a file that asks for nothing as it is, and a trailing comma in its place", () => {
    const text = `import { table } from "@neithly-com/sdk/table";\ndb.with(users).select();\n`;
    expect(withTypeKeys("src/a.ts", text, "acme--login")).toBe(text);
    const comma = `import { users } from "@neithly-com/sdk/table";\nusers.with({},);\n`;
    expect(withTypeKeys("src/a.ts", comma, "acme--login")).toContain(
      'users.with({}, "acme--login",)',
    );
  });
});

describe("the names a file points at a row by", () => {
  it("are those of the people and of the types of the extension, as the project names them", () => {
    const files = {
      ...FILES,
      "src/a.table.ts": `import { people as persons } from "./people";
import { groups } from "./types/groups.type";
import { other } from "./other";`,
    };
    expect(linkedNames(files, "src/a.table.ts", "acme--teams")).toEqual({
      persons: "users",
      groups: "acme--teams:groups",
    });
    expect(linkedNames(files, "src/people.ts", "acme--teams")).toEqual({ people: "users" });
  });
});
