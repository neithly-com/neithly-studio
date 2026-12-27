import "#src/styles.css";
import { FileText, Plug, Table2 } from "lucide-react";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { type FoldGroup, FoldList, FoldLines } from "#src/components/fold-list";
import { showLanguage } from "#src/i18n/i18n";

const group = (id: string, count: number, more: Partial<FoldGroup> = {}): FoldGroup => ({
  id,
  label: id,
  icon: Table2,
  color: "slate",
  items: Array.from({ length: count }, (_, at) => ({ key: `${at}`, name: `${id} ${at}` })),
  ...more,
});

it("opens every group of a short list, and leaves out one with no line", async () => {
  const screen = await render(
    <FoldList groups={[group("Tables", 2), group("Files", 4), group("Routes", 0)]} />,
  );
  await expect.element(screen.getByText("Tables 1")).toBeVisible();
  await expect.element(screen.getByText("Files 3")).toBeVisible();
  expect(screen.getByText("Routes").query()).toBeNull();
});

it("opens one group at a time in a long list", async () => {
  const screen = await render(<FoldList groups={[group("Tables", 4), group("Files", 4)]} />);
  await expect.element(screen.getByText("Tables 1")).toBeVisible();
  await expect.element(screen.getByText("Files 1")).not.toBeVisible();

  await screen.getByText("Files", { exact: true }).click();
  await expect.element(screen.getByText("Files 1")).toBeVisible();
  await expect.element(screen.getByText("Tables 1")).not.toBeVisible();
});

it("keeps a group folded when asked, without counting its lines", async () => {
  const files = group("Files", 9, { folded: true, icon: FileText });
  const screen = await render(
    <FoldList groups={[files, group("Tables", 2), group("Routes", 3)]} />,
  );
  await expect.element(screen.getByText("Tables 1")).toBeVisible();
  await expect.element(screen.getByText("Routes 1")).toBeVisible();
  await expect.element(screen.getByText("Files 1")).not.toBeVisible();
});

it("says what is counted, the whole note of a line, its control by its name, and one foot", async () => {
  await showLanguage("en");
  const note = `Kept in ${"orders_of_the_customers_".repeat(5)}archive`;
  const screen = await render(
    <div style={{ width: 400 }}>
      <FoldList
        groups={[
          {
            ...group("Tables", 0),
            count: "1,204 rows",
            foot: "Their rows are deleted.",
            items: [
              {
                key: "orders",
                name: "orders",
                note,
                alert: true,
                end: (name) => <button aria-labelledby={name}>Set</button>,
              },
            ],
          },
        ]}
      />
    </div>,
  );
  await expect.element(screen.getByText("1,204 rows")).toBeVisible();
  await expect.element(screen.getByText("Their rows are deleted.")).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "orders" })).toBeVisible();
  await expect.element(screen.getByLabelText("1 to look at")).toBeVisible();
  const said = screen.getByText(note).element();
  expect(said.scrollWidth).toBeLessThanOrEqual(said.clientWidth);
  expect(said.clientHeight).toBeGreaterThan(20);
});

const item = (name: string, more: Partial<FoldGroup["items"][number]> = {}) => ({
  key: name,
  name,
  code: true,
  ...more,
});

// More than six things in all: the groups are folded but one.
const kinds: FoldGroup[] = [
  {
    id: "tables",
    label: "Tables",
    icon: Table2,
    color: "slate",
    items: ["a", "b", "c", "d"].map((name) => item(name)),
  },
  {
    id: "routes",
    label: "Routes",
    icon: Plug,
    color: "blue",
    items: [
      item("GET /billing/payments", { alert: true, tag: "Taken", note: "Already served by x.ts" }),
      item("POST /billing/webhook"),
      item("GET /billing/payments/:id"),
    ],
  },
];

it("opens the group that holds an alert and says its count beside the number of items", async () => {
  await showLanguage("en");
  const screen = await render(<FoldList groups={kinds} />);
  // The first group is folded, the one with an alert is open, with its mark on the line.
  await expect.element(screen.getByText("Taken")).toBeVisible();
  await expect.element(screen.getByText("a", { exact: true })).not.toBeVisible();
  await expect.element(screen.getByLabelText("1 to look at")).toBeVisible();
});

it("shows the alert of a folded group too", async () => {
  await showLanguage("en");
  const screen = await render(
    <FoldList
      groups={[
        { ...kinds[0]!, items: [item("a", { alert: true }), ...kinds[0]!.items] },
        kinds[1]!,
      ]}
    />,
  );
  // Two groups hold an alert: the first is open, the other is folded and still says it.
  await expect.element(screen.getByLabelText("1 to look at").nth(1)).toBeVisible();
});

it("draws two facts as plain lines: an icon, a note, and what becomes of each at the right", async () => {
  const screen = await render(
    <FoldLines
      items={[
        { key: "a", icon: Plug, name: "Sign-in", note: "Until it is reactivated.", tag: "Blocked" },
        { key: "b", icon: FileText, name: "What was done", tag: "Kept" },
      ]}
    />,
  );
  await expect.element(screen.getByText("Sign-in")).toBeVisible();
  await expect.element(screen.getByText("Until it is reactivated.")).toBeVisible();
  await expect.element(screen.getByText("Blocked")).toBeVisible();
  await expect.element(screen.getByText("Kept")).toBeVisible();
  // No chevron: nothing to open.
  expect(screen.getByRole("group").query()).toBeNull();
});
