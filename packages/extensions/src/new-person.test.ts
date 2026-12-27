import { describe, expect, it } from "vitest";

import { missingFields, NEW_PERSON_SLUG, newPersonSource } from "./new-person";

const table = { export: "usersTable", id: "id", columns: { email: "mail", name: "name" } };

describe("the workflow « New person » (#2002)", () => {
  it("names the fields the table has no column for", () => {
    expect(missingFields({ email: "email", name: "name" })).toEqual([]);
    expect(missingFields({ email: "email" })).toEqual(["name"]);
    expect(missingFields({})).toEqual(["email", "name"]);
  });

  it("adds the row in the columns of the table and answers its id", () => {
    const text = newPersonSource(table);
    expect(text).toContain('slug: "new-person"');
    expect(NEW_PERSON_SLUG).toBe("new-person");
    expect(text).toContain("import { type Db, usersTable } from");
    expect(text).toContain(".values({ mail: input.email, name: input.name })");
    expect(text).toContain(".returning({ id: usersTable.id })");
  });

  it("declares the same two fields whatever the table", () => {
    const other = newPersonSource({
      export: "peopleTable",
      id: "uuid",
      columns: { email: "e", name: "n" },
    });
    expect(other).toContain("z.object({ email: z.string().email(), name: z.string().min(1) })");
    expect(other).toContain("peopleTable.uuid");
  });

  it("refuses a name that is not an identifier, which would write code of someone else", () => {
    expect(() => newPersonSource({ ...table, export: "x; drop()" })).toThrow(/not a name/);
    expect(() => newPersonSource({ ...table, columns: { email: "a b", name: "n" } })).toThrow(
      /not a name/,
    );
  });
});
