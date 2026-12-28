import "./styles.css";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { MigrationTrial } from "#src/api/generated/api.schemas";
import { showLanguage } from "#src/i18n/i18n";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

// The table of the columns Dev would refuse is drawn on the common base (#2398, #2526): the same
// columns and widths as before, the name of the column frozen as the name of its row.

const FILE = "packages/db/migrations/20261223100000_customers_and_orders/migration.sql";
const SOON = { timeout: 5000 };
const dev = { ...project.environments[0]!, slug: "dev", name: "Dev", deployedByTool: true };
const trial: MigrationTrial = {
  pending: ["20261223100000_customers_and_orders"],
  heldBy: null,
  trial: {
    state: "blocked",
    blockers: [
      {
        kind: "required",
        table: "clients",
        column: "phone",
        type: "text",
        migration: FILE,
        tableRows: 50,
        rows: 50,
      },
      {
        kind: "required",
        table: "orders",
        column: "quantity",
        type: "integer",
        migration: FILE,
        tableRows: 9,
        rows: 9,
      },
    ],
  },
};

mockApi(
  getListProjectsMockHandler({ projects: [{ ...project, environments: [dev] }] }),
  http.get("*/projects/:projectId/repository/migrations/trial", () => HttpResponse.json(trial)),
);

afterEach(async () => {
  await page.viewport(1280, 800);
  await showLanguage("fr");
});

describe("the table of the columns Dev would refuse", () => {
  it.each([
    ["en", ["Column", "Problem", "What to do", "Value"]],
    ["fr", ["Colonne", "Problème", "Que faire", "Valeur"]],
  ] as const)(
    "keeps its columns, widths and row names at 1024 px (%s)",
    async (language, titles) => {
      await showLanguage(language);
      await page.viewport(1024, 800);
      await renderApp("/projects/boutique/environments/dev/migration?branch=add-customers");
      await expect.element(page.getByRole("table"), SOON).toBeVisible();
      await showLanguage(language);
      const table = page.getByRole("table").element();
      expect(table.querySelectorAll("tbody tr")).toHaveLength(4);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const heads = [...table.querySelectorAll('thead th[scope="col"]')];
      expect(heads.map((head) => head.textContent)).toEqual(titles);
      const width = (head: Element) => Math.round(head.getBoundingClientRect().width);
      expect(width(heads[2]!)).toBe(14 * rem);
      expect(width(heads[3]!)).toBe(15 * rem);
      // A line per table spans the four columns, and the name of each column is the head of its row.
      const groups = [...table.querySelectorAll('th[scope="colgroup"]')];
      expect(groups.map((group) => group.getAttribute("colspan"))).toEqual(["4", "4"]);
      expect([...table.querySelectorAll('th[scope="row"]')].map((row) => row.textContent)).toEqual([
        expect.stringContaining("phone"),
        expect.stringContaining("quantity"),
      ]);
      expect(getComputedStyle(table.querySelector('th[scope="row"]')!).position).toBe("sticky");
    },
  );
});
