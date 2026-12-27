// The type of a table as a tag, in the lists of tables (ADR 0100).
import "../../styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentTablesMockHandler,
} from "#src/api/generated/api.msw";
import { CLIENTS, groups, people, typedProject } from "#src/components/table-types/fixture";
import { engine, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const SOON = { timeout: 5000 };

beforeEach(async () => {
  await page.viewport(1440, 900);
});

describe("the tag of a type", () => {
  it("is in the list of the elements, and says who brings it on hover only", async () => {
    worker.use(...typedProject([people, groups]).handlers);
    const screen = await renderApp(`/projects/boutique/editor?path=${encodeURIComponent(CLIENTS)}`);
    const tables = screen.getByRole("region", { name: "Tables" });
    await expect.element(tables.getByText("Utilisateurs"), SOON).toBeVisible();
    expect(tables.getByText(/Portée/).query()).toBeNull();
    await tables.getByText("Groupes").hover();
    await expect.element(page.getByText("Type apporté par l'extension Portée"), SOON).toBeVisible();
  });

  it("says the type in the language of the console when its extension translates it (#2410)", async () => {
    const translated = { ...groups, label: "Groups", labels: { fr: "Groupes" } };
    worker.use(...typedProject([people, translated]).handlers);
    const screen = await renderApp(`/projects/boutique/editor?path=${encodeURIComponent(CLIENTS)}`);
    const tables = screen.getByRole("region", { name: "Tables" });
    await expect.element(tables.getByText("Groupes"), SOON).toBeVisible();
    expect(tables.getByText("Groups", { exact: true }).query()).toBeNull();
  });

  it("is on the card of the table in the database, before its columns", async () => {
    const { handlers } = typedProject([people, groups]);
    const id = { name: "id", type: "uuid", notNull: true, hasDefault: false, primaryKey: true };
    worker.use(
      ...handlers,
      http.get("*/projects/:projectId/applications", () =>
        HttpResponse.json({
          branch: "main",
          problem: null,
          changed: false,
          applications: project.applications,
          kinds: {},
          unrecognised: [],
        }),
      ),
      getReadEnvironmentEngineMockHandler(engine),
      getReadEnvironmentTablesMockHandler({
        writes: true,
        tables: ["clients", "equipes", "produits"].map((name) => ({
          name,
          columns: [id],
          primaryKey: ["id"],
          foreignKeys: [],
        })),
      }),
    );
    const screen = await renderApp("/projects/boutique/environments/production/database");
    const cards = screen.getByRole("list", { name: "Tables" });
    await expect.element(cards.getByText("Utilisateurs"), SOON).toBeVisible();
    const heads = [...cards.element().querySelectorAll("button > span:first-of-type")];
    expect(heads.map((head) => head.textContent)).toEqual([
      "clientsUtilisateurs1 colonne",
      "equipesGroupes1 colonne",
      "produits1 colonne",
    ]);
  });
});
