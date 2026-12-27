/** An extension that asks for two columns of the people and brings a type. */
export const PEOPLE = `import { column, users } from "@neithly-com/sdk/table";
import { boolean, text } from "drizzle-orm/pg-core";

export const people = users.with({
  // The address they sign in with.
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column('Blocked account', boolean(), { optional: true }),
});
`;
export const GROUPS = `import { column, self, tableType } from "@neithly-com/sdk/table";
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
export const FILES = { "src/people.ts": PEOPLE, "src/types/groups.type.ts": GROUPS };
export const email = {
  name: "email",
  label: "E-mail",
  kind: "text",
  unique: true,
  ignoreCase: true,
};
export const blocked = {
  name: "blocked",
  label: "Blocked account",
  kind: "boolean",
  optional: true,
};
