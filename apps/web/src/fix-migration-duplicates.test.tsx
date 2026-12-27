import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { MigrationTrial } from "#src/api/generated/api.schemas";
import { health, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

// The uniqueness that rows already break, on the page that fixes the migrations Dev would refuse
// (ADR 0087, #1957). docs/test-plan/checking-the-migrations-before-a-merge.md.

const SOON = { timeout: 5000 };
const FILE = "packages/db/migrations/20261223100000_customers_and_orders/migration.sql";

const dev = { ...project.environments[0]!, slug: "dev", name: "Dev", deployedByTool: true };
const withDev = { ...project, environments: [dev, ...project.environments.slice(1)] };

let answer: MigrationTrial;
const sent: unknown[] = [];

const worker = mockApi(
  getListProjectsMockHandler({ projects: [withDev] }),
  http.get("*/projects/:projectId/repository/migrations/trial", () => HttpResponse.json(answer)),
  http.post("*/projects/:projectId/repository/migrations", async ({ request }) => {
    sent.push(await request.json());
    return HttpResponse.json(
      {
        id: "0198f0b2-0000-7000-8000-0000000000bc",
        kind: "migrations",
        branch: "add-customers",
        commit: null,
        status: "queued",
        createdAt: "2026-12-23T10:00:00.000Z",
        startedAt: null,
        endedAt: null,
        steps: [],
      },
      { status: 202 },
    );
  }),
);

async function open(trial: MigrationTrial) {
  answer = trial;
  sent.length = 0;
  return renderApp("/projects/boutique/environments/dev/migration?branch=add-customers");
}

describe("the uniqueness that rows already break (#1957)", () => {
  const duplicates: MigrationTrial = {
    pending: ["20261223100000_customers_and_orders"],
    heldBy: null,
    trial: {
      state: "blocked",
      blockers: [
        {
          kind: "duplicate",
          migration: FILE,
          table: "clients",
          column: "email",
          columns: ["email"],
          ignoreCase: true,
          tableRows: 430,
          rows: 430,
        },
        {
          kind: "duplicate",
          migration: FILE,
          table: "orders",
          column: "city, code",
          columns: ["city", "code"],
          tableRows: 50,
          rows: 2,
        },
      ],
    },
  };
  /** An API of Dev that answers, with the features it lists. */
  const apiWith = (features: string[]) =>
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/health", () =>
        HttpResponse.json({
          ...health,
          applications: [
            {
              applicationId: project.applications[0]!.id,
              state: "up",
              self: null,
              revision: features.length > 0 ? 29 : 28,
              features,
              http: { status: 200 },
              figures: null,
            },
          ],
        }),
      ),
    );

  it("says how many rows share a value, never a value, with a link to those rows and one way out", async () => {
    apiWith(["explicit", "rows.duplicates"]);
    const screen = await open(duplicates);
    const table = screen.getByRole("table");
    await expect
      .element(
        table.getByText(
          "430 lignes partagent leur valeur avec une autre ligne, sans tenir compte des majuscules, et cette colonne doit être unique",
        ),
        SOON,
      )
      .toBeVisible();
    await expect
      .element(
        table.getByText(
          "2 lignes partagent leur valeur avec une autre ligne, et cette colonne doit être unique",
        ),
      )
      .toBeVisible();
    // The tool never picks which row stays: undoing the change is the only fix.
    await expect
      .element(screen.getByRole("combobox", { name: "Que faire de email" }))
      .toBeDisabled();
    await expect
      .element(screen.getByRole("combobox", { name: "Que faire de email" }))
      .toHaveValue("undo");
    const links = screen.getByRole("link", { name: "Voir les lignes" });
    await expect.element(links.first(), SOON).toBeVisible();
    const hrefs = links.elements().map((one) => decodeURIComponent(one.getAttribute("href") ?? ""));
    expect(hrefs[0]).toContain("/environments/dev/database");
    expect(hrefs[0]).toContain("table=clients");
    expect(hrefs[0]).toContain('"op":"duplicate"');
    // The scope names columns, not rows: the same link for 2 rows as for 430.
    expect(hrefs[1]).toContain("with");
    await screen.getByRole("button", { name: "Enregistrer les corrections" }).click();
    await expect.element(screen.getByText(/Les corrections sont enregistrées/), SOON).toBeVisible();
    expect(sent).toEqual([
      {
        branch: "add-customers",
        fix: {
          undoAll: false,
          fixes: [
            { table: "clients", column: "email", action: "undo" },
            { table: "orders", column: "city, code", action: "undo" },
          ],
        },
      },
    ]);
  });

  it("keeps the count and shows no link when the API of the project is older than revision 29", async () => {
    apiWith([]);
    const screen = await open(duplicates);
    await expect.element(screen.getByText(/430 lignes partagent leur valeur/), SOON).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Voir les lignes" }))
      .not.toBeInTheDocument();
  });
});
