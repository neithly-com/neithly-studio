import { expect, it } from "vitest";
import { page } from "vitest/browser";

// The documentation tab of a route of a controller: its Swagger decorators, read from the code.
import { setPreferences } from "#src/lib/preferences";
import { renderApp } from "#src/testing";
import { served, pause } from "#src/visual-edit/fixtures";

const CTRL = "apps/api/src/clients/clients.controller.ts";
const TEXT = `import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiOkResponse, ApiQuery, ApiResponse } from "@nestjs/swagger";
import { type Db, clientsTable } from "@repo/db";

@Controller()
export class ClientsController {
  constructor(private readonly db: Db) {}

  @Get("clients")
  @ApiOperation({ summary: "Lister les clients", description: "Renvoie les clients, triés par nom.\\nParcourez la liste avec \`limit\` et \`offset\`." })
  @ApiQuery({ name: "limit", description: "Nombre de clients par page", required: false })
  @ApiQuery({ name: "offset", description: "Position de départ", required: false })
  @ApiOkResponse({ description: "La liste des clients, sans les colonnes privées", schema: { example: [{ id: "0198f0b2-7c1a-7000-8000-00000000a1b2", name: "Atelier Verrier", email: "contact@verrier.example" }] } })
  @ApiResponse({ status: 400, description: "Une entrée n'est pas valide" })
  async list() {
    return this.db.select().from(clientsTable).orderBy(clientsTable.name);
  }
}
`;
it("shows what a route says of itself for Swagger, in a tab of its own", async () => {
  await page.viewport(1500, 1100);
  served.shipOrder = TEXT;
  setPreferences({ editorView: "organigram" });
  await renderApp(`/projects/boutique/editor?path=${CTRL}`, { keepPreferences: true });
  await pause(3000);
  const tab = [...document.querySelectorAll('[role="tab"]')].find(
    (b) => b.textContent === "Documentation",
  ) as HTMLElement;
  tab.click();
  await pause(1500);
  await expect
    .element(page.getByPlaceholder("Ce que fait la route, en quelques mots"))
    .toHaveValue("Lister les clients");
  await expect.element(page.getByText("Nombre de clients par page")).toBeVisible();
  await expect.element(page.getByText("Une entrée n'est pas valide")).toBeVisible();
  await expect.element(page.getByText(/Exemple de réponse 200/)).toBeVisible();
  // The JSON is cut into coloured tokens: its text is read whole.
  expect(document.querySelector("pre")?.textContent).toContain('"name": "Atelier Verrier"');
});

it("writes the summary of a route in its controller", async () => {
  await page.viewport(1500, 1100);
  served.shipOrder = TEXT.replace(/ {2}@ApiOperation[^\n]*\n/, "");
  setPreferences({ editorView: "organigram" });
  await renderApp(`/projects/boutique/editor?path=${CTRL}`, { keepPreferences: true });
  await pause(3000);
  (
    [...document.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent === "Documentation",
    ) as HTMLElement
  ).click();
  await pause(800);
  const field = page.getByPlaceholder("Ce que fait la route, en quelques mots");
  await field.fill("Lister les clients");
  (document.activeElement as HTMLElement).blur();
  await pause(2500);
  const code = [...document.querySelectorAll(".cm-content")]
    .map((node) => node.textContent)
    .join("");
  expect(code).toContain("ApiOperation");
  expect(code).toContain("Lister les clients");
});

const codeOf = () =>
  [...document.querySelectorAll(".cm-content")].map((node) => node.textContent).join("");

it("adds a route to the controller, and takes one out", async () => {
  await page.viewport(1500, 1100);
  served.shipOrder = TEXT;
  setPreferences({ editorView: "organigram" });
  await renderApp(`/projects/boutique/editor?path=${CTRL}`, { keepPreferences: true });
  await pause(3000);
  await page.getByRole("button", { name: "Nouvelle route…" }).click();
  await page.getByLabelText("Chemin").fill("ping");
  await page.getByRole("button", { name: "Créer" }).click();
  await pause(2500);
  expect(codeOf()).toContain('@Get("ping")');
  await page.getByRole("button", { name: "Supprimer la route" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await pause(2500);
  expect(codeOf()).not.toContain('@Get("clients")');
});
