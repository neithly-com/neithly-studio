import { describe, expect, it } from "vitest";

import { lockText, readLock } from "./lock";
import {
  declaredFields,
  missingFields,
  NEW_PERSON_SLUG,
  newPersonSource,
  sentFields,
} from "./new-person";

const table = { export: "usersTable", id: "id", columns: { email: "mail", name: "name" } };

describe("the workflow « New person » (#2002)", () => {
  it("names the field the table has no column for, the e-mail", () => {
    expect(missingFields({ email: "email", name: "name" })).toEqual([]);
    // The name goes where the table has a place for it: the workflow takes it anyway.
    expect(missingFields({ email: "email" })).toEqual([]);
    expect(missingFields({ name: "name" })).toEqual(["email"]);
  });

  it("adds the row in the columns of the table and answers its id", () => {
    const text = newPersonSource(table);
    expect(text).toContain('slug: "new-person"');
    expect(NEW_PERSON_SLUG).toBe("new-person");
    expect(text).toContain("import { type Db, usersTable } from");
    expect(text).toContain(".values({ mail: input.email, name: input.name })");
    expect(text).toContain(".returning({ id: usersTable.id })");
  });

  it("leaves out the name when the table has no column for it, which would not compile", () => {
    const text = newPersonSource({ export: "usersTable", id: "id", columns: { email: "mail" } });
    expect(text).toContain(".values({ mail: input.email })");
    expect(text).not.toContain("input.name }");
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
    expect(() => newPersonSource({ ...table, columns: { email: "__proto__" } })).toThrow(
      /not a name/,
    );
    expect(() => newPersonSource({ ...table, columns: { email: "a b", name: "n" } })).toThrow(
      /not a name/,
    );
  });
});

describe("the lock that says the workflow was written (#2002)", () => {
  it("goes up to version 12, which a tool from before refuses", () => {
    const lock = { version: 1, extensions: {}, newPerson: { file: "apps/api/x.workflow.ts" } };
    const written = lockText(readLock(JSON.stringify(lock)));
    expect(JSON.parse(written)).toMatchObject({ version: 12, newPerson: lock.newPerson });
    expect(readLock(written).newPerson).toEqual(lock.newPerson);
    expect(JSON.parse(lockText({ version: 1, extensions: {} })).version).toBe(1);
  });

  it("reads the fields an extension sends and those the workflow takes", () => {
    const call = `await engine.callWorkflow("new-person", { email: profile.email, name, avatar: { url: x, size: 1 } }, { tx });`;
    expect(sentFields(call)).toEqual(["email", "name", "avatar"]);
    expect(sentFields(`engine.callWorkflow("new-person", { email, avatar})`)).toEqual([
      "email",
      "avatar",
    ]);
    expect(sentFields(`engine.callWorkflow('other', { zzz: 1 })`)).toEqual([]);
    expect(sentFields(`engine.callWorkflow('new-person', input)`)).toEqual([]);
    expect(declaredFields(undefined)).toEqual(["email", "name"]);
    expect(declaredFields(newPersonSource(table))).toEqual(["email", "name"]);
    const grown = newPersonSource(table).replace(
      "name: z.string().min(1) }",
      "name: z.string().min(1), plan: z.string() }",
    );
    expect(declaredFields(grown)).toEqual(["email", "name", "plan"]);
    expect(
      declaredFields(
        `@Workflow({ input: z.object({ email: z.string(), plan: z.string().max(3) }) })`,
      ),
    ).toEqual(["email", "plan"]);
  });
});
