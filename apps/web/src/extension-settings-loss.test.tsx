// What other settings of an extension take out of the project (#2021), said before they are written.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getGetRepositoryMockHandler,
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import type { ExtensionItem, ExtensionPreview } from "#src/api/generated/api.schemas";
import { linkedRepository, MAIN_API, project, signedIn } from "#src/test-fixtures";
import { emptyPreview } from "#src/test-preview";
import { mockApi, renderApp } from "#src/testing";

const AUTH = "acme--auth";
const extension: ExtensionItem = {
  id: AUTH,
  name: "Auth",
  version: "1.0.0",
  description: "Se connecter par e-mail.",
  type: "module",
  tier: "community",
  source: {
    repository: "acme/auth",
    folder: "",
    ref: "v1.0.0",
    commit: "a".repeat(40),
    installedAt: "2026-12-20T01:00:00.000Z",
  },
  family: null,
  language: null,
  model: false,
  targets: ["nestjs"],
  icon: null,
  banner: null,
  tools: [],
  uses: [],
  planSettings: [
    {
      name: "reset",
      options: [],
      default: true,
      label: { en: "Reset", fr: "Mot de passe oublié" },
    },
  ],
};

const loss = {
  key: AUTH,
  name: "Auth",
  from: "1.0.0",
  to: "1.0.0",
  repository: "acme/auth",
  gone: [
    { kind: "table", table: null, name: "auth_reset" },
    { kind: "variable", table: null, name: "AUTH_RESET_URL" },
    { kind: "route", table: null, name: "POST /auth/reset" },
  ],
  notes: [],
  silent: [],
} satisfies ExtensionPreview["updates"][number];

/** The plan without « reset » loses its table, its variable and its route; with it, nothing. */
const planOf = (reset: boolean): ExtensionPreview => ({
  ...emptyPreview,
  plan: `reset=${reset}`,
  settings: { reset },
  installed: "1.0.0",
  files: [{ path: `packages/${AUTH}/src/reset.table.ts`, change: "removed" }],
  updates: reset ? [] : [loss],
});

const branches = [{ name: "dev", head: "1".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" }];
const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler({
    ...linkedRepository,
    workspace: { defaultBranch: "dev", branches },
  }),
  getListExtensionsMockHandler({ extensions: [extension], unread: 0 }),
  http.get("*/session", () => HttpResponse.json(signedIn)),
  http.get("*/marketplace", () =>
    HttpResponse.json({ fetchedAt: null, stale: false, extensions: [] }),
  ),
  http.get("*/projects/:projectId/services", () =>
    HttpResponse.json({ branch: "dev", services: [] }),
  ),
  http.get("*/projects/:projectId/applications", () =>
    HttpResponse.json({
      branch: "dev",
      devBranch: "dev",
      problem: null,
      changed: false,
      applications: project.applications,
      kinds: { [MAIN_API]: "nestjs" },
      unrecognised: [],
    }),
  ),
  http.post("*/projects/:projectId/extensions/:id/preview", async ({ request }) => {
    const { settings } = (await request.json()) as { settings: { reset: boolean } };
    return HttpResponse.json(planOf(settings.reset));
  }),
);

beforeEach(async () => {
  worker.use(
    http.get("*/projects/:projectId/extensions", () =>
      HttpResponse.json({
        branch: "dev",
        extensions: [
          {
            slug: AUTH,
            id: "acme/auth",
            version: "1.0.0",
            apps: ["api"],
            settings: { reset: true },
            tables: ["auth_reset"],
            routes: [],
            providers: [],
            overrides: {},
            reason: "chosen",
            provides: [],
            requires: [],
          },
        ],
      }),
    ),
  );
  await page.viewport(1280, 900);
});

const LOST = "Ce que ce changement retire";

describe("what a change of settings takes out", () => {
  it("is listed in the Settings tab with what is lost, until the settings are put back", async () => {
    const screen = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    const reset = screen.getByRole("switch", { name: "Mot de passe oublié" });
    await expect.element(reset).toBeChecked();
    expect(screen.getByText(LOST).elements()).toHaveLength(0);
    await reset.click();
    const lost = screen.getByRole("region", { name: LOST });
    await expect
      .element(lost.getByRole("row", { name: /Table auth_reset/ }))
      .toMatchTextContent(/La table et toutes ses lignes, dans chaque environnement/);
    await expect
      .element(lost.getByRole("row", { name: /Variable AUTH_RESET_URL/ }))
      .toMatchTextContent(/Sa valeur : elle n'est plus lue/);
    await expect
      .element(lost.getByRole("row", { name: /Route POST \/auth\/reset/ }))
      .toMatchTextContent(/Les applications qui l'appellent reçoivent une erreur 404/);
    // It warns, and stops nothing.
    await expect
      .element(screen.getByRole("button", { name: "Appliquer en brouillons" }))
      .toBeEnabled();
    await reset.click();
    await expect.element(lost).not.toBeInTheDocument();
  });

  it("says beside it which routes change address, once the runtime is written again", async () => {
    worker.use(
      http.post("*/projects/:projectId/extensions/:id/preview", () =>
        HttpResponse.json({
          ...planOf(false),
          globalPrefix: "/api",
          addressChanges: [
            { extension: "Stripe", routes: 3, before: "/stripe", after: "/api/stripe" },
          ],
        }),
      ),
    );
    const screen = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    await screen.getByRole("switch", { name: "Mot de passe oublié" }).click();
    await expect
      .element(screen.getByText("L'adresse des routes de 1 extension change"))
      .toBeVisible();
    await expect.element(screen.getByText(/une fois les réglages changés/)).toBeVisible();
    await expect
      .element(screen.getByRole("row", { name: /Stripe · 3 routes/ }))
      .toMatchTextContent(/\/stripe.*\/api\/stripe/);
  });

  it("is listed under the settings of the window, with no step on a new version", async () => {
    const screen = await renderApp(`/extensions?project=boutique&extension=${AUTH}`);
    await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("button", { name: "Continuer" }).click();
    const reset = dialog.getByRole("switch", { name: "Mot de passe oublié" });
    await reset.click();
    const lost = dialog.getByRole("region", { name: LOST });
    await expect.element(lost.getByRole("row", { name: /Table auth_reset/ })).toBeVisible();
    expect(dialog.getByText("Noms qui disparaissent").elements()).toHaveLength(0);
    await reset.click();
    await expect.element(lost).not.toBeInTheDocument();
  });

  it("waits for each route that goes with what the project set on it, and sends what was accepted", async () => {
    const own = { extension: AUTH, name: "Auth" };
    const sent: unknown[] = [];
    worker.use(
      http.post("*/projects/:projectId/extensions/:id/preview", () =>
        HttpResponse.json({
          ...planOf(false),
          droppedRoutes: [
            {
              ...own,
              route: "POST /auth/reset",
              access: { role: "admin" },
              rateLimit: { requests: 3, seconds: 60 },
            },
            { ...own, route: "GET /auth/reset", access: "user" },
          ],
        }),
      ),
      http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ branch: "dev", files: [], extensions: [AUTH] });
      }),
    );
    const accepted = { [AUTH]: ["POST /auth/reset", "GET /auth/reset"] };
    const READ = "J'ai lu, continuer sans ces réglages";

    const window = await renderApp(`/extensions?project=boutique&extension=${AUTH}`);
    await window.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
    const dialog = window.getByRole("dialog");
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await dialog.getByRole("button", { name: "Continuer" }).click();
    const add = dialog.getByRole("button", { name: "Mettre à jour en brouillons" });
    await expect.element(dialog.getByText("Accès : le rôle admin")).toBeVisible();
    await expect.element(dialog.getByText("Limite de débit : 3 par 60 s")).toBeVisible();
    await expect.element(dialog.getByText("Accès : Un utilisateur connecté")).toBeVisible();
    await expect.element(add).toBeDisabled();
    await dialog.getByRole("checkbox", { name: READ }).first().click();
    await expect.element(add).toBeDisabled();
    await dialog.getByRole("checkbox", { name: READ }).last().click();
    await add.click();
    await expect.poll(() => sent).toMatchObject([{ dropRoutes: accepted }]);
    await window.unmount();

    const tab = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    await tab.getByRole("switch", { name: "Mot de passe oublié" }).click();
    const apply = tab.getByRole("button", { name: "Appliquer en brouillons" });
    const boxes = tab.getByRole("checkbox", { name: READ });
    await expect.element(boxes.first()).toBeVisible();
    await expect.element(apply).toBeDisabled();
    await boxes.first().click();
    await boxes.last().click();
    await apply.click();
    await expect.poll(() => sent).toMatchObject([{}, { dropRoutes: accepted }]);
  });

  it("waits for the choice on a route that a new version cannot keep, and says which answer", async () => {
    const route = "POST /auth/reset";
    const sent: unknown[] = [];
    worker.use(
      http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ branch: "dev", files: [], extensions: [AUTH] });
      }),
      http.post("*/projects/:projectId/extensions/:id/preview", () =>
        HttpResponse.json({
          ...planOf(false),
          droppedRoutes: [
            { extension: AUTH, name: "Auth", route, turnedOff: ["POST /auth/forgot"] },
          ],
        }),
      ),
    );
    const screen = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    await screen.getByRole("switch", { name: "Mot de passe oublié" }).click();
    const warning = screen.getByRole("alert").filter({ hasText: route });
    await expect.element(warning).toMatchTextContent(/que vous aviez désactivée/);
    await expect
      .element(warning)
      .toMatchTextContent(/Répond après ce changement : POST \/auth\/forgot/);
    const apply = screen.getByRole("button", { name: "Appliquer en brouillons" });
    await expect.element(apply).toBeDisabled();
    await warning.getByRole("checkbox").click();
    await apply.click();
    const accepted = { [AUTH]: [route, "POST /auth/forgot"] };
    await expect.poll(() => sent).toMatchObject([{ dropRoutes: accepted }]);
  });

  it("shows a route to accept that appeared since the preview, once the add is refused", async () => {
    let late = false;
    worker.use(
      http.post("*/projects/:projectId/extensions/:id/preview", () =>
        HttpResponse.json({
          ...planOf(false),
          droppedRoutes: late
            ? [{ extension: AUTH, name: "Auth", route: "POST /auth/reset", access: "user" }]
            : [],
        }),
      ),
      http.post("*/projects/:projectId/extensions/:id", () => {
        late = true;
        return HttpResponse.json({ problem: "extension_not_added" }, { status: 409 });
      }),
    );
    const screen = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    await screen.getByRole("switch", { name: "Mot de passe oublié" }).click();
    const apply = screen.getByRole("button", { name: "Appliquer en brouillons" });
    await apply.click();
    await expect.element(screen.getByText("Accès : Un utilisateur connecté")).toBeVisible();
    await expect.element(apply).toBeDisabled();
  });
});
