import "#src/styles.css";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import type { AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import { TableCard } from "#src/components/database/tables-home";
import { showLanguage } from "#src/i18n/i18n";

const NAME = "historique_des_interventions_de_maintenance_preventive_des_fours_industriels";
const COLUMN = "intervention_description_tres_longue_pour_tester_les_en_tetes";
const POINTED = "fournisseurs_des_pieces_detachees_de_remplacement_agreees";

const table: AdminTablesTablesItem = {
  name: NAME,
  primaryKey: ["id"],
  columns: [
    { name: "id", type: "uuid", notNull: true, hasDefault: true, primaryKey: true },
    { name: COLUMN, type: "text", notNull: true, hasDefault: false, primaryKey: false },
    { name: "supplier_id", type: "uuid", notNull: true, hasDefault: false, primaryKey: false },
  ],
  foreignKeys: [{ columns: ["supplier_id"], table: POINTED, foreignColumns: ["id"] }],
};

/** The lines a text is drawn on, each as the characters it holds, read from the layout. */
function linesOf(element: Element): string[] {
  const lines = new Map<number, string>();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    for (let index = 0; index < text.length; index++) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const top = Math.round(range.getBoundingClientRect().top);
      lines.set(top, (lines.get(top) ?? "") + text[index]);
    }
  }
  return [...lines.entries()].sort(([a], [b]) => a - b).map(([, line]) => line);
}

it("breaks the long names of a card after an underscore, never inside a word", async () => {
  await showLanguage("fr");
  const screen = await render(
    // The width of a card at 1366 px, three to a row.
    <div style={{ width: 282 }}>
      <TableCard table={table} extension={undefined} type={undefined} onOpen={() => undefined} />
    </div>,
  );
  const card = screen.getByRole("button").element();
  for (const name of [NAME, COLUMN, POINTED]) {
    // The innermost element that holds the name, the others being its parents.
    const holder = [...card.querySelectorAll("span")]
      .filter((span) => span.children.length > 0 && span.textContent?.startsWith(name))
      .at(-1);
    expect(holder, name).toBeDefined();
    const lines = linesOf(holder!);
    expect(lines.length, name).toBeGreaterThan(1);
    // Every line but the last ends where the name could break: after an underscore (the column
    // name goes on with its colon, which is no part of the name).
    for (const line of lines.slice(0, -1)) {
      expect(line, `${name}: ${line}`).toMatch(/_$/);
    }
  }
});
