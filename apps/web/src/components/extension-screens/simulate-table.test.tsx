// The table of a simulation is drawn on the common base (#2398): its table names are row headers
// frozen at the left, its titles are column headers, and the frame holds the scroll, so a long name
// never widens the page. Written from the sheets of the common table and `docs/dev/interface.md`.
import "../../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { SimulateTable } from "#src/components/extension-screens/simulate-table";
import { showLanguage } from "#src/i18n/i18n";

const LONG = "a_very_long_name_of_a_table_that_would_widen_the_whole_page_when_it_wraps_nowhere";
const yes = { read: "yes", create: "yes", update: "no", delete: "depends" } as const;
const rows = [
  {
    table: LONG,
    count: "exact",
    visible: 12,
    total: 340,
    actions: yes,
    scopes: { delete: "own" },
    from: { read: "role" },
    cost: { index: "none", ms: 62 },
  },
  { table: "orders", count: "exact", visible: 3, total: 4, actions: yes },
] as const;

afterEach(() => page.viewport(1280, 800));

describe.each([
  ["en", "Table", "Comes from", "Simulation"],
  ["fr", "Table", "Vient de", "Simulation"],
] as const)("the table of a simulation (%s)", (language, first, from, name) => {
  it("freezes the table names, titles every column and keeps the page whole", async () => {
    await showLanguage(language);
    await page.viewport(390, 800);
    const screen = await render(
      <div style={{ width: 340 }}>
        <SimulateTable label={name} rows={[...rows]} sourced costed nameOf={(id) => id} />
      </div>,
    );
    await expect.element(screen.getByRole("columnheader", { name: first })).toBeVisible();
    await expect.element(screen.getByRole("columnheader", { name: from })).toBeInTheDocument();
    expect(screen.getByRole("columnheader").elements()).toHaveLength(7);
    const heads = screen.getByRole("rowheader").elements();
    expect(heads).toHaveLength(2);
    expect(getComputedStyle(heads[0]!).position).toBe("sticky");
    // Named once, by the keyboard stop of the frame, which scrolls here.
    await expect.element(screen.getByRole("region", { name })).toBeVisible();
    expect(document.documentElement.scrollWidth > window.innerWidth).toBe(false);
  });
});
