// The add window, on a table whose code is read by the reader of the index: a need for a link to the
// table itself finds the foreign key the code already has (#2460).
import "../../styles.css";
import { readFile } from "@repo/element-index";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { ElementIndex } from "#src/api/generated/api.schemas";
import { openAdd } from "#src/components/table-types/add-fixture";
import { need, people, SCOPE } from "#src/components/table-types/fixture";
import { project } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const SOON = { timeout: 5000 };
const PATH = "packages/db/src/tables/equipes.table.ts";
const CODE = `import { snakeCase, text, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

export const equipesTable = snakeCase.table("equipes", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  parent_id: uuid("parent_id").references((): AnyPgColumn => equipesTable.id),
});
`;

beforeEach(async () => {
  await page.viewport(1366, 900);
});

describe("a link to the table itself, in the add window", () => {
  it("proposes the foreign key the table has, not a new column", async () => {
    const index: ElementIndex = {
      branch: "main",
      head: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
      oldVersionColumns: [],
      permissionUses: [],
      truncated: false,
      problems: [],
      elements: readFile(PATH, CODE).elements,
    };
    const groups = {
      type: `${SCOPE.key}:groups`,
      label: "Groupes",
      extension: SCOPE,
      unique: true,
      asked: [
        {
          extension: SCOPE,
          columns: [
            need("name", "Nom", "text"),
            need("parent", "Parent", "link", { to: "self", optional: true }),
          ],
        },
      ],
      tables: [],
    };
    const { dialog, choose } = await openAdd(
      worker,
      SCOPE,
      [{ ...people, asked: [{ extension: SCOPE, columns: [] }], tables: [] }, groups],
      { index },
    );
    await choose("Table des utilisateurs", /^equipes/);
    await choose("Table Groupes", /^equipes/);
    await expect
      .element(dialog.getByRole("combobox", { name: "Parent" }), SOON)
      .toHaveValue("parent_id");
    expect(dialog.getByText("parent_id_2").query()).toBeNull();
  });
});
