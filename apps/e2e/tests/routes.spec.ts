import { expect, type Page, test } from "@playwright/test";

import { withProject } from "#fixtures/platform";

// A route and who may call it, end to end (docs/test-plan/a-route-for-a-signed-in-user.md): the real
// console, API and executor, over a bare repository the executor made from the starter of a project.
// What they ask of the console is its names (the window of a new route, its access, its roles), which
// the Permissions screens of the extensions do not change.

/** Opens the editor of the project on `dev`, which accepts changes, and the window of a new route in `src`. */
async function openNewRoute(page: Page, project: { id: string }) {
  await page.goto(`/projects/${project.id}/editor?branch=dev`);
  await page.getByRole("treeitem", { name: "api", exact: true }).click();
  const source = page.getByRole("treeitem", { name: "src", exact: true });
  await source.click();
  await source.click({ button: "right" });
  await page.getByRole("menuitem", { name: "New route…" }).click();
  return page.getByRole("dialog", { name: "New route" });
}

/** Fills the window with an empty route in a new controller, for `access`, and creates it. */
async function createRoute(dialog: ReturnType<Page["getByRole"]>, page: Page, access: string) {
  await dialog.getByRole("textbox", { name: "File name" }).fill("catalog.controller.ts");
  await dialog.getByRole("textbox", { name: "Path prefix" }).fill("/catalog");
  await dialog.getByRole("button", { name: "Empty" }).click();
  await dialog.getByRole("textbox", { name: "Path", exact: true }).fill("/ping");
  await dialog.getByRole("combobox", { name: "Access" }).click();
  await page.getByRole("option", { name: access }).click();
  await dialog.getByRole("button", { name: "Create" }).click();
  // A route for a signed-in user brings the guard and the people controller with it: its page can
  // take longer than the default 5 s to show on a loaded runner.
  await expect(page.getByRole("heading", { name: "/catalog/ping" })).toBeVisible({
    timeout: 20_000,
  });
}

/** The files the changes of the branch list, read in the window of the changes. */
async function changedFiles(page: Page) {
  await page.getByText(/Changes · [1-9]/).click();
  const changes = page.getByRole("dialog", { name: /Changes on/ });
  await expect(changes.getByRole("button", { name: "Added: catalog.controller.ts" })).toBeVisible();
  return changes;
}

// The executor writes the starter of the project, and the editor reads it again after each draft.
test("makes a route for a signed-in user, gives it a role, then opens it to everyone", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await withProject("Routes journey", async (project) => {
    const dialog = await openNewRoute(page, project);
    // Nothing is made before the controller and the path are named.
    await expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled();
    await createRoute(dialog, page, "Signed-in user");

    // It asks for a signed-in user, with what that needs written as drafts, the guard among them.
    await expect(page.getByText("Signed-in user", { exact: true }).first()).toBeVisible();
    const changes = await changedFiles(page);
    await expect(changes.getByRole("button", { name: "Added: user.guard.ts" })).toBeVisible();
    await expect(
      changes.getByRole("button", { name: "Added: people.controller.ts" }),
    ).toBeVisible();
    await changes.getByRole("button", { name: "Close" }).click();

    // No extension of this project signs people in: the settings say so.
    await page.getByRole("tab", { name: "Settings" }).click();
    await expect(page.getByText("No sign-in method")).toBeVisible();

    // A role that the project does not have yet is created from the field, and written on the route.
    await page.getByRole("combobox", { name: "Roles" }).fill("editor");
    await page.getByRole("option", { name: "Create the role “editor”" }).click();
    const code = page.locator(".cm-content");
    await page.getByRole("button", { name: "Code" }).click();
    await expect(code).toContainText('@ForUser({ roles: ["editor"] })');

    // Open to everyone: the decorator leaves, the route stays.
    await page.getByRole("button", { name: "Flowchart" }).click();
    await page.getByRole("tab", { name: "Settings" }).click();
    await page.getByRole("combobox", { name: "Access" }).click();
    await page.getByRole("option", { name: "Public" }).click();
    await page.getByRole("button", { name: "Code" }).click();
    await expect(code).toContainText('@Get("ping")');
    await expect(code).not.toContainText("@ForUser");
  });
});

test("brings no guard and no table of people with a public route", async ({ page }) => {
  test.setTimeout(120_000);
  await withProject("Routes public", async (project) => {
    await createRoute(await openNewRoute(page, project), page, "Public");

    // The controller and its place in the module: the people and the guard come only to a project
    // that asks for them.
    const changes = await changedFiles(page);
    await expect(changes.getByRole("button", { name: "Changed: app.module.ts" })).toBeVisible();
    await expect(changes.getByRole("button", { name: "Added: user.guard.ts" })).toHaveCount(0);
    await expect(changes.getByRole("button", { name: "Added: people.controller.ts" })).toHaveCount(
      0,
    );
  });
});
