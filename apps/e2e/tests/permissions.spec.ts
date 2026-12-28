import type { Page } from "@playwright/test";

import { call, withProject } from "#fixtures/platform";
import { vouchFor } from "#fixtures/registry";
import {
  addToProject,
  documentOf,
  draftOf,
  forgetOfficial,
  keyOf,
  openPermissions,
} from "#tests/extension-journey";
import { expect, test } from "#tests/fixtures";

// The screens of the official extensions Permissions, Named permissions and Scope, end to end
// (docs/test-plan/screens-of-extensions.md): the extensions of their own repository, imported and
// added to a project through the console, under a signed registry the tool checks as it does that of
// the owner. What each screen writes is read back from the changes of the branch.

/** Picks an option of the menu a cell of a grid opens. */
async function pick(page: Page, cell: string | RegExp, option: string) {
  await page.getByRole("button", { name: cell }).click();
  await page.getByRole("menuitem", { name: option, exact: true }).click();
}

async function rolesOf(projectId: string) {
  const { content } = await draftOf(projectId, "Permissions", "data/permissions.json");
  const read: { roles: { id: string; name: string }[] } = JSON.parse(content);
  return read.roles;
}

async function permissionsOf(projectId: string) {
  const { content } = await draftOf(projectId, "Named permissions", "data/named-permissions.json");
  const read: { permissions: { id: string }[] } = JSON.parse(content);
  return read.permissions;
}

// @network: the extensions are read from their repository on GitHub, so the job `e2e-network` of the
// CI runs these, apart from the others.
test.describe("the permission extensions", { tag: "@network" }, () => {
  // One worker, one test after the other: the extensions installed are those of the whole instance.
  test.describe.configure({ mode: "default", timeout: 120_000 });

  test.beforeAll(async () => {
    await forgetOfficial();
    await vouchFor(["permissions", "named-permissions", "scope"]);
  });
  test.afterAll(async () => {
    await forgetOfficial();
  });

  test("adds a role, keeps Admin in place and grants a right on a table", async ({
    page,
    openConsole,
  }) => {
    await withProject("Permissions journey", async ({ id, slug }) => {
      await addToProject(page, openConsole, slug, "Permissions");
      await openPermissions(page, openConsole, slug);
      const permissions = () => documentOf(id, "Permissions", "permissions.json");

      await page.getByRole("tab", { name: "Rôles" }).click();
      await page.getByRole("button", { name: "Ajouter un rôle" }).click();
      // The new card is the only one the screen did not have. Its menu is found without saying how
      // the screen names a role not renamed yet (#2513).
      await page.getByRole("button", { name: /^Menu de (?!Admin$|User$)/ }).click();
      await page.getByRole("menuitem", { name: "Renommer" }).click();
      const name = page.getByRole("textbox", { name: "Renommer" });
      await name.fill("Manager");
      await name.press("Enter");
      await expect(page.getByRole("button", { name: "Menu de Manager" })).toBeVisible();
      await expect.poll(permissions).toMatchObject({
        roles: [
          { id: "r_admin", name: "Admin", system: true },
          { id: "r_user", name: "User" },
          { id: expect.stringMatching(/^r_[a-z0-9]+$/), name: "Manager" },
        ],
      });

      // The system role can be neither removed nor moved; a role of the project can.
      await page.getByRole("button", { name: "Menu de Manager" }).click();
      await expect(page.getByRole("menuitem", { name: "Retirer" })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Menu de Admin" }).click();
      await expect(page.getByRole("menuitem", { name: "Renommer" })).toBeVisible();
      await expect(page.getByRole("menuitem", { name: "Retirer" })).toHaveCount(0);
      await expect(page.getByRole("menuitem", { name: "Au premier niveau" })).toHaveCount(0);
      await page.keyboard.press("Escape");

      // Admin passes every rule: its column has nothing to set.
      await page.getByRole("tab", { name: "Droits" }).click();
      // Once the grid is drawn: an absence checked before it would say nothing.
      await expect(
        page.getByRole("button", { name: "utilisateurs, Manager, Lire: Aucune règle" }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /^utilisateurs, Admin,/ })).toHaveCount(0);
      await pick(page, "utilisateurs, Manager, Lire: Aucune règle", "Autorisé");
      await expect(
        page.getByRole("button", { name: "utilisateurs, Manager, Lire: Autorisé" }),
      ).toBeVisible();
      // The role the code and the database know is its id, made when it was added.
      const manager = (await rolesOf(id)).find((role) => role.name === "Manager")?.id;
      expect(manager).toBeDefined();
      await expect.poll(permissions).toHaveProperty("rules", {
        utilisateurs: { [String(manager)]: { read: "granted" } },
      });
    });
  });

  test("creates a named permission, refuses its name twice and gives it to a role", async ({
    page,
    openConsole,
  }) => {
    await withProject("Named permissions journey", async ({ id, slug }) => {
      await addToProject(page, openConsole, slug, "Permissions");
      await addToProject(page, openConsole, slug, "Named permissions");
      await openPermissions(page, openConsole, slug);
      await page.getByRole("tab", { name: "Permissions nommées" }).click();
      const named = () => documentOf(id, "Named permissions", "named-permissions.json");

      const add = page.getByRole("button", { name: "Ajouter une permission" });
      const save = page.getByRole("button", { name: "Enregistrer" });
      const field = page.getByRole("textbox", { name: "Permission" });
      await add.click();
      // A permission is asked for by its name: none, nothing to save.
      await expect(save).toBeDisabled();
      await field.fill("orders.cancel");
      await page.getByRole("combobox", { name: "Table" }).selectOption("utilisateurs");
      await page.getByRole("textbox", { name: "Ce qu'elle permet" }).fill("Annuler une commande");
      await save.click();
      // The row being made stays until the write is answered, beside the one it made.
      await expect(save).toHaveCount(0);
      await expect(page.getByRole("rowheader", { name: "orders.cancel" })).toBeVisible();

      await add.click();
      await field.fill("orders.cancel");
      await expect(save).toBeDisabled();
      await page.getByRole("button", { name: "Annuler" }).click();

      // Without Scope, a permission is over every row or none: no scope is offered.
      await page.getByRole("button", { name: /^orders\.cancel, User,/ }).click();
      const everyRow = page.getByRole("menuitem", { name: "Toutes les lignes" });
      await expect(everyRow).toBeVisible();
      await expect(page.getByRole("menuitem", { name: "Les siennes" })).toHaveCount(0);
      await everyRow.click();
      await expect(
        page.getByRole("button", { name: "orders.cancel, User, Permission: Toutes les lignes" }),
      ).toBeVisible();

      await expect.poll(named).toMatchObject({
        permissions: [
          { name: "orders.cancel", table: "utilisateurs", description: "Annuler une commande" },
        ],
      });
      // A role holds a permission by their ids, so that renaming one loses nothing.
      const [made] = await permissionsOf(id);
      await expect.poll(named).toHaveProperty("roles", { r_user: { [String(made?.id)]: "all" } });
    });
  });

  test("brings the Scope tab, its two columns and the rows a right reaches", async ({
    page,
    openConsole,
  }) => {
    await withProject("Scope journey", async ({ id, slug }) => {
      await addToProject(page, openConsole, slug, "Permissions");
      await openPermissions(page, openConsole, slug);
      const tab = page.getByRole("tab", { name: "Portée" });
      await expect(page.getByRole("tab", { name: "Droits" })).toBeVisible();
      await expect(tab).toHaveCount(0);

      await addToProject(page, openConsole, slug, "Scope");
      await openPermissions(page, openConsole, slug);
      const scope = () => documentOf(id, "Scope", "scope.json");
      await tab.click();
      const owner = page.getByRole("textbox", { name: "Colonne du propriétaire" });
      const group = page.getByRole("textbox", { name: "Colonne du groupe" });
      await expect(owner).toHaveValue("owner_id");
      await expect(group).toHaveValue("group_id");
      // A field is written as the person leaves it.
      await owner.fill("created_by");
      await owner.press("Tab");
      await expect.poll(scope).toHaveProperty("ownerColumn", "created_by");
      await group.fill("team_id");
      await group.press("Tab");
      await expect.poll(scope).toHaveProperty("groupColumn", "team_id");

      await page.getByRole("tab", { name: "Droits" }).click();
      await pick(page, "utilisateurs, User, Lire: Aucune règle", "Autorisé");
      await pick(page, "utilisateurs, User, Lire: Autorisé", "Leurs propres lignes");
      await expect(
        page.getByRole("button", {
          name: "utilisateurs, User, Lire: Autorisé, Leurs propres lignes",
        }),
      ).toBeVisible();
      await pick(page, /^groups, User, Lignes de toute la ligne/, "Leur groupe");

      await expect.poll(scope).toMatchObject({ ownerColumn: "created_by", groupColumn: "team_id" });
      await expect.poll(scope).toHaveProperty("rules", {
        utilisateurs: { r_user: { read: "own" } },
        groups: { r_user: { row: "group" } },
      });
      await expect
        .poll(() => documentOf(id, "Permissions", "permissions.json"))
        .toHaveProperty("rules.utilisateurs.r_user", { read: "granted" });
    });
  });

  test("hides the screens of a screen file changed in the project, until it is restored", async ({
    page,
    openConsole,
  }) => {
    await withProject("Permissions changed", async ({ id, slug }) => {
      await addToProject(page, openConsole, slug, "Permissions");
      const file = "screens/matrix.screen.json";
      const signed = await draftOf(id, "Permissions", file);
      // One rank apart: still a valid screen, no longer the one the registry signed.
      await call("PUT", `/projects/${id}/repository/drafts`, {
        branch: "dev",
        path: `packages/${keyOf("Permissions")}/${file}`,
        content: signed.content.replace('"rank": 40', '"rank": 41'),
        base: signed.base,
        baseSha: signed.baseSha,
        previous: signed.updatedAt,
      });

      await openConsole(`/projects/${slug}`);
      const navigation = page.getByRole("navigation", { name: "Navigation" });
      await navigation.getByRole("link", { name: "Permissions (masquée)" }).click();
      await expect(page.getByRole("alert")).toContainText(
        "ne correspondent plus à la version officielle 1.0.0",
      );
      await expect(page.getByRole("tab", { name: "Droits" })).toHaveCount(0);

      await page.getByRole("button", { name: "Rétablir la version officielle" }).click();
      await navigation.getByRole("link", { name: "Permissions", exact: true }).click();
      await expect(page.getByRole("tab", { name: "Droits" })).toBeVisible();
      await expect
        .poll(async () => (await draftOf(id, "Permissions", file)).content)
        .toBe(signed.content);
    });
  });
});
