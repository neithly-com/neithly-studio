import { describe, expect, it } from "vitest";

import {
  readTableTypes,
  tableImport,
  withoutExtension,
  withoutPeople,
  withoutTypedTable,
  withTypedTable,
} from "./table-types";

const BY_HAND = `import { linked, tableTypes } from "@repo/extension-sdk/table-types";

import { clientsTable } from "./tables/clients.table";
import { teamsTable } from "./tables/teams.table";

export const types = tableTypes({
  // Our customers sign in too.
  users: linked(clientsTable, {
    id: "id",
    name: ["prenom", "nom"],
    columns: {
      "acme--login": { email: "courriel" }, // the address of the invoices
      "acme--teams": { group: "equipe_id" },
    },
  }),
  "acme--teams:groups": [
    linked(teamsTable, { id: "id", columns: { "acme--teams": { name: "libelle" } } }),
  ],
});
`;
const clients = {
  type: "users",
  table: "clientsTable",
  from: "./tables/clients.table",
  id: "id",
  name: ["prenom", "nom"],
};

describe("the types of the tables of a project", () => {
  it("are read with the columns that answer each extension", () => {
    expect(readTableTypes(BY_HAND)).toEqual([
      {
        ...clients,
        columns: { "acme--login": { email: "courriel" }, "acme--teams": { group: "equipe_id" } },
      },
      {
        type: "acme--teams:groups",
        table: "teamsTable",
        from: "./tables/teams.table",
        id: "id",
        name: [],
        columns: { "acme--teams": { name: "libelle" } },
      },
    ]);
    expect(readTableTypes("export const types = {};")).toBeUndefined();
  });

  it("start a file, which reads back as what was written", () => {
    const typed = { ...clients, columns: { "acme--login": { email: "courriel" } } };
    const groups = {
      type: "acme--teams:groups",
      table: "teamsTable",
      from: tableImport("packages/db/src/tables/teams.table.ts"),
      id: "id",
      name: [],
      columns: { "acme--teams": {} },
    };
    const text = withTypedTable(withTypedTable(undefined, typed), groups)!;
    expect(readTableTypes(text)).toEqual([typed, groups]);
    expect(text).toContain('import { linked, tableTypes } from "@repo/extension-sdk/table-types";');
    expect(text).toContain('import { clientsTable } from "./tables/clients.table";');
  });

  it("take the columns of one more extension, and leave what was written by hand", () => {
    const text = withTypedTable(BY_HAND, {
      ...clients,
      columns: { "ada--crm": { phone: "tel" } },
    })!;
    expect(readTableTypes(text)![0]!.columns).toEqual({
      "acme--login": { email: "courriel" },
      "acme--teams": { group: "equipe_id" },
      "ada--crm": { phone: "tel" },
    });
    expect(text).toContain("// Our customers sign in too.");
    expect(text).toContain("// the address of the invoices");
    expect(withTypedTable(text, { ...clients, columns: { "ada--crm": { phone: "tel" } } })).toBe(
      text,
    );
  });

  it("change one column at a time: comments, and what is no longer asked, stay", () => {
    const own = `"acme--login": {
      // the one of the invoices
      email: "courriel",
      old: "ancien",
      phone: "tel",
    }`;
    const text = withTypedTable(undefined, { ...clients, columns: { "acme--login": {} } })!.replace(
      '"acme--login": {  }',
      own,
    );
    expect(text).toContain(own);
    const same = { ...clients, columns: { "acme--login": { email: "courriel" } } };
    expect(withTypedTable(text, same)).toBe(text);

    const next = withTypedTable(text, {
      ...clients,
      columns: { "acme--login": { email: "adresse", name: "nom" } },
      unanswered: { "acme--login": ["phone"] },
    })!;
    expect(next).toContain("// the one of the invoices");
    expect(readTableTypes(next)![0]!.columns["acme--login"]).toEqual({
      email: "adresse",
      old: "ancien",
      name: "nom",
    });
  });

  it("give a type for several tables to one more", () => {
    const more = {
      type: "acme--teams:groups",
      table: "clientsTable",
      from: "./tables/clients.table",
      id: "id",
      name: [],
      columns: { "acme--teams": { name: "nom" } },
    };
    expect(readTableTypes(withTypedTable(BY_HAND, more)!)!.map((each) => each.table)).toEqual([
      "clientsTable",
      "teamsTable",
      "clientsTable",
    ]);
  });

  it("lose what an extension asked and the types it brought, and nothing else", () => {
    const text = withoutExtension(BY_HAND, "acme--teams");
    expect(readTableTypes(text)).toEqual([
      { ...clients, columns: { "acme--login": { email: "courriel" } } },
    ]);
    expect(text).not.toContain("teamsTable");
    expect(text).toContain("// Our customers sign in too.");

    const none = withoutExtension(text, "acme--login");
    expect(readTableTypes(none)).toEqual([{ ...clients, columns: {} }]);
    expect(withoutExtension(none, "acme--login")).toBe(none);
  });

  it("lose only the people of an extension that stays and no longer asks for them", () => {
    const [users, groups] = readTableTypes(BY_HAND)!;
    const text = withoutPeople(BY_HAND, "acme--teams");
    expect(readTableTypes(text)).toEqual([
      { ...users, columns: { "acme--login": { email: "courriel" } } },
      groups,
    ]);
    expect(withoutPeople(text, "acme--teams")).toBe(text);
  });

  it("are not changed in a file written in a way the tool does not read", () => {
    expect(withTypedTable("export const types = make();", { ...clients, columns: {} })).toBe(
      undefined,
    );
  });

  it("lose a table that leaves its type, with the import only it used", () => {
    const people = withoutTypedTable(BY_HAND, "users", "clientsTable");
    expect(readTableTypes(people)?.map(({ type }) => type)).toEqual(["acme--teams:groups"]);
    expect(people).not.toContain("clientsTable");
    expect(people).toContain("teamsTable");
    const none = withoutTypedTable(people, "acme--teams:groups", "teamsTable");
    expect(readTableTypes(none)).toEqual([]);
    expect(none).not.toContain("linked");
    // Another table than the one that has it: nothing leaves.
    expect(withoutTypedTable(BY_HAND, "users", "teamsTable")).toBe(BY_HAND);
  });

  it("lose the display name of a person when no column says it any more", () => {
    const text = withTypedTable(BY_HAND, { ...clients, name: [], columns: {} });
    expect(readTableTypes(text!)?.[0]).toMatchObject({ id: "id", name: [] });
    expect(text).not.toContain("prenom");
  });
});
