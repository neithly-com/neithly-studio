// A page of rows read again (a sort, a filter, another page) keeps the rows it had, dimmed, and says
// the table is busy (#2398, sheet 6 of the mockups: 60 %, `aria-busy`), without losing a choice made.
import "./styles.css";
import { describe, expect, it, onTestFinished } from "vitest";

import {
  getListEnvironmentRowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentTablesMockHandler,
} from "#src/api/generated/api.msw";
import { engine, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const column = (name: string, primaryKey = false) => ({
  name,
  type: "text",
  notNull: primaryKey,
  hasDefault: false,
  primaryKey,
});
const orders = {
  name: "orders",
  columns: [column("id", true), column("note")],
  primaryKey: ["id"],
  foreignKeys: [],
};

// A read with a sort waits until the test lets it through, so that the busy state can be seen.
let release = () => {};
let gate = Promise.resolve();
mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentEngineMockHandler(engine),
  getReadEnvironmentTablesMockHandler({ writes: true, tables: [orders] }),
  getListEnvironmentRowsMockHandler(async ({ request }) => {
    if (new URL(request.url).searchParams.has("sort")) await gate;
    return {
      total: 2,
      rows: [
        { id: "ord_1", note: "first" },
        { id: "ord_2", note: "second" },
      ],
    };
  }),
);

describe("the rows of a table of the database, read again", () => {
  it("are dimmed and said busy until the new page is in, keeping the row chosen", async () => {
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    onTestFinished(release);
    const screen = await renderApp("/projects/boutique/environments/local/database?table=orders");
    const table = screen.getByRole("table", { name: "Lignes de orders" });
    await expect.element(table).not.toHaveAttribute("aria-busy");
    const rows = () => table.element().querySelector("tbody") as HTMLElement;
    expect(getComputedStyle(rows()).opacity).toBe("1");

    const box = screen.getByRole("checkbox", { name: "Choisir la ligne ord_1" });
    await box.click();
    await screen.getByRole("button", { name: "Trier par note" }).click();

    await expect.element(table).toHaveAttribute("aria-busy", "true");
    expect(getComputedStyle(rows()).opacity).toBe("0.6");
    // The old rows stay, and so does the choice.
    await expect.element(screen.getByRole("rowheader", { name: "ord_1" })).toBeVisible();
    expect(box.element()).toBeChecked();

    release();
    await expect.element(table).not.toHaveAttribute("aria-busy");
    expect(getComputedStyle(rows()).opacity).toBe("1");
    expect(box.element()).toBeChecked();
  });
});
