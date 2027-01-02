// The tables of a schema's fields, of a table's columns and of the columns a type asks for are
// drawn on the common base (#2398): each is a named table, the name of its row is a frozen row
// header, its frame holds the scroll so a long name never widens the page, and the keyboard
// stop of an overflowing frame says it scrolls without taking the name of the table.
import "../styles.css";
import type { IndexedTable, SchemaShape } from "@repo/element-index";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { FieldTable } from "#src/components/field-table";
import { TableForm } from "#src/components/table-form";
import { MatchTable } from "#src/components/table-types/match-table";
import { showLanguage } from "#src/i18n/i18n";

const LONG = "a_very_long_name_of_a_column_that_would_widen_the_whole_page_when_it_wraps_nowhere";
const at = { from: 0, to: 10, line: 1, endLine: 1 };
const shape = {
  fields: [{ name: LONG, type: "text", code: "z.string()", at }],
  rules: [],
  // Not a field of the form: only the fields are read.
} as unknown as SchemaShape;
const table: IndexedTable = {
  kind: "table",
  path: "packages/db/src/tables/clients.table.ts",
  at,
  name: "clients",
  columns: [{ name: LONG, type: "text", at }],
};
const client = new QueryClient();
const wide = () => document.documentElement.scrollWidth > window.innerWidth;

afterEach(() => page.viewport(1280, 800));

describe.each([
  [
    "en",
    "Input",
    "Columns of clients",
    "Columns of clients for the type Users",
    ", scrollable",
    ", scrollable",
  ],
  [
    "fr",
    "Entrée",
    "Colonnes de clients",
    "Colonnes de clients pour le type Utilisateurs",
    ", défilant",
    ", défilantes",
  ],
] as const)(
  "the tables of fields and columns on the base (%s)",
  (language, input, columns, match, said, matchSaid) => {
    it("name their table, freeze the name of the row and keep the page whole at 390 px", async () => {
      await showLanguage(language);
      await page.viewport(390, 800);
      const screen = await render(
        <QueryClientProvider client={client}>
          <div style={{ width: 340 }}>
            <FieldTable shape={shape} label={input} />
            <TableForm table={table} place={0} tables={[]} />
            <MatchTable
              place="step"
              type={{ type: "users", label: "Users", labels: { fr: "Utilisateurs" } }}
              types={[]}
              lines={[]}
              table={undefined}
              typed={undefined}
              matching={{ table: "clients", created: true, id: "id", name: [], answers: {} }}
              targetOf={() => undefined}
              onChange={() => undefined}
            />
          </div>
        </QueryClientProvider>,
      );
      // The frame of a table that overflows on a phone has a stop named apart: the table keeps its name.
      for (const name of [input, columns, match]) {
        await expect.element(screen.getByRole("table", { name, exact: true })).toBeInTheDocument();
      }
      await expect.element(screen.getByRole("region", { name: input + said })).toBeInTheDocument();
      await expect
        .element(screen.getByRole("region", { name: match + matchSaid }))
        .toBeInTheDocument();
      // The name of each row is a row header, kept at the left of its frame while it scrolls.
      for (const header of screen.getByRole("rowheader").elements()) {
        expect(getComputedStyle(header).position).toBe("sticky");
      }
      expect(wide()).toBe(false);
    });
  },
);
