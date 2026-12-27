// Tables without a frame of their own that moved onto the common base (#2398, group 1): the names of
// the columns of a module, the columns it brings, the input of a workflow an event starts, and the
// inputs and responses of a route. Written from the sheets of the common table and its rule in
// `docs/dev/interface.md`: each is a named table, its row names are row headers, its titles are column
// headers, and the frame holds the scroll, so a long name never widens the page.
import "../../styles.css";
import type { IndexedWorkflow } from "@repo/element-index";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { BringsPane } from "#src/components/extensions/brings/brings-pane";
import { TableNames } from "#src/components/extensions/table-names";
import { WorkflowSettings } from "#src/components/organigram/workflow-settings";
import { RouteDocumentation } from "#src/components/route-documentation";
import { showLanguage } from "#src/i18n/i18n";
import { emptyPreview } from "#src/test-preview";

const LONG =
  "a_very_long_column_name_of_a_table_that_would_widen_the_whole_page_when_it_wraps_nowhere";
const tables: ExtensionPreview["renamable"] = [
  {
    original: "stripe_payments",
    name: "stripe_payments",
    columns: [
      { key: "id", name: "id", type: "uuid" },
      { key: LONG, name: LONG, type: "text" },
    ],
  },
];

afterEach(() => page.viewport(1280, 800));

const client = new QueryClient();
const inClient = (node: ReactNode) => (
  <QueryClientProvider client={client}>{node}</QueryClientProvider>
);
const wide = () => document.documentElement.scrollWidth > window.innerWidth;

describe.each([
  ["en", "Names in the database of the columns of stripe_payments", "Column"],
  ["fr", "Noms dans la base des colonnes de stripe_payments", "Colonne"],
] as const)("the names of the columns of a module (%s)", (language, name, title) => {
  it("is a named table of row and column headers, and keeps the page whole", async () => {
    await showLanguage(language);
    await page.viewport(390, 800);
    const screen = await render(
      <div style={{ width: 340 }}>
        <TableNames tables={tables} renames={{}} onRename={() => undefined} />
      </div>,
    );
    await expect.element(screen.getByLabelText(name, { exact: true })).toBeVisible();
    await expect.element(screen.getByRole("columnheader", { name: title })).toBeVisible();
    expect(screen.getByRole("rowheader").elements()).toHaveLength(2);
    expect(wide()).toBe(false);
  });
});

describe("the columns a module brings", () => {
  const preview: ExtensionPreview = {
    ...emptyPreview,
    tables: ["stripe_payments"],
    renamable: tables,
  };
  it("is a named table with the column as the name of its row, in both languages", async () => {
    await showLanguage("en");
    const en = await render(
      <BringsPane preview={preview} pick={{ group: "tables", key: "stripe_payments" }} />,
    );
    await expect
      .element(en.getByLabelText("Columns of stripe_payments", { exact: true }))
      .toBeVisible();
    await expect.element(en.getByRole("rowheader", { name: "id" })).toBeVisible();
    await en.unmount();
    await showLanguage("fr");
    const fr = await render(
      <BringsPane preview={preview} pick={{ group: "tables", key: "stripe_payments" }} />,
    );
    await expect
      .element(fr.getByLabelText("Colonnes de stripe_payments", { exact: true }))
      .toBeVisible();
  });
});

const workflow: IndexedWorkflow = {
  kind: "workflow",
  path: "src/thank.workflow.ts",
  at: { from: 0, to: 1, line: 1, endLine: 1 },
  form: "decorator",
  version: 1,
  trigger: { type: "event", event: "Payment received" },
  inputOf: "event",
  declared: { emits: [], waits: [] },
  emits: [],
  waits: [],
  outline: [],
};

describe("the input of a workflow an event starts", () => {
  it("names its fields table and heads each field as a row", async () => {
    await showLanguage("en");
    const screen = await render(
      inClient(
        <WorkflowSettings
          workflow={workflow}
          started={{
            name: "Payment received",
            path: "src/p.event.ts",
            fields: ["amount", "email"],
          }}
          events={[]}
          locked
          onEdit={() => Promise.resolve(undefined)}
        />,
      ),
    );
    await expect
      .element(screen.getByLabelText("Fields of the input", { exact: true }))
      .toBeVisible();
    await expect.element(screen.getByRole("rowheader", { name: "amount" })).toBeVisible();
    await expect.element(screen.getByRole("columnheader", { name: "Field" })).toBeVisible();
  });
});

describe("the inputs and the responses of a route", () => {
  const doc = {
    inputs: [{ name: "limit", in: "query" as const, description: "How many to list" }],
    responses: [{ status: 404, description: "Not found" }],
  };
  it("are two named tables, the input and the status heading their rows", async () => {
    await showLanguage("en");
    const screen = await render(
      inClient(
        <RouteDocumentation
          doc={doc}
          route="GET /clients"
          onEdit={() => Promise.resolve(undefined)}
        />,
      ),
    );
    await expect.element(screen.getByLabelText("Inputs", { exact: true })).toBeVisible();
    await expect.element(screen.getByRole("rowheader", { name: "limit" })).toBeVisible();
    await expect.element(screen.getByLabelText("Responses", { exact: true })).toBeVisible();
    await expect.element(screen.getByRole("rowheader", { name: "404" })).toBeVisible();
  });

  it("keeps the fields to add a line in the table, and the page whole at 390 px", async () => {
    await showLanguage("fr");
    await page.viewport(390, 800);
    const screen = await render(
      inClient(
        <RouteDocumentation
          doc={doc}
          route="GET /clients"
          onEdit={() => Promise.resolve(undefined)}
        />,
      ),
    );
    await expect.element(screen.getByLabelText("Entrées", { exact: true })).toBeVisible();
    expect(wide()).toBe(false);
  });
});
