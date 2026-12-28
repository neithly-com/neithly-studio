import type { Page } from "@playwright/test";

import { OFFICIAL_REPOSITORY } from "#fixtures/official-extensions";
import { call } from "#fixtures/platform";
import { expect } from "#tests/fixtures";

// The way of a person who gives a project the official permission extensions: imported into the
// instance from their repository, added to the project from their page, then used on the screens
// they bring to it.

export type Official = "Permissions" | "Named permissions" | "Scope";

/** The folder of its package in a project, and its key in the instance. */
export const keyOf = (name: Official) => `neithly-com--${name.toLowerCase().replaceAll(" ", "-")}`;

type OpenConsole = (path: string) => Promise<void>;

interface Installed {
  extensions: { id: string }[];
}

/** Uninstalls them all, those that need another first; no project may still use them. */
export async function forgetOfficial() {
  const { extensions } = await call<Installed>("GET", "/extensions");
  for (const name of ["Scope", "Named permissions", "Permissions"] as const) {
    if (extensions.some((each) => each.id === keyOf(name))) {
      await call("DELETE", `/extensions/${keyOf(name)}`);
    }
  }
}

/** Imports it from its repository, unless an earlier test of this file already did. */
async function importOnce(page: Page, openConsole: OpenConsole, name: Official) {
  const { extensions } = await call<Installed>("GET", "/extensions");
  if (extensions.some((each) => each.id === keyOf(name))) return;
  await openConsole("/extensions");
  await page.getByRole("button", { name: "Importer une extension" }).click();
  const dialog = page.getByRole("dialog", { name: "Importer une extension" });
  await dialog.getByRole("textbox", { name: "Dépôt" }).fill(OFFICIAL_REPOSITORY);
  await dialog.getByRole("button", { name: "Lire" }).click();
  await dialog.getByRole("radio", { name: new RegExp(`^${name} \\d`) }).click();
  await dialog.getByRole("button", { name: "Installer" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}

/**
 * Adds it to the API of the project, as changes of `dev`. A table a step asks for (the people, the
 * groups) is made by the extension.
 */
export async function addToProject(
  page: Page,
  openConsole: OpenConsole,
  slug: string,
  name: Official,
) {
  await importOnce(page, openConsole, name);
  await openConsole(`/extensions/${keyOf(name)}?project=${slug}`);
  await page.getByRole("button", { name: /^Ajouter aux applications de / }).click();
  const dialog = page.getByRole("dialog", { name: new RegExp(`^Ajouter ${name} à `) });
  const next = dialog.getByRole("button", { name: "Continuer" });
  const createTable = async (field: string) => {
    await next.click();
    await dialog.getByRole("combobox", { name: field }).click();
    await page.getByRole("option", { name: "Créer une table" }).click();
    await next.click();
  };
  if (name === "Permissions") {
    await createTable("Table des utilisateurs");
    // The names of its own tables, kept as they are.
    await expect(dialog.getByRole("textbox", { name: "Nom de la table" })).toHaveValue(
      "permissions_done",
    );
    await next.click();
  }
  if (name === "Scope") await createTable("Table Groupes");
  await dialog.getByRole("button", { name: "Ajouter en brouillons" }).click();
  await expect(dialog.getByRole("status")).toContainText("est ajouté en brouillons sur dev", {
    timeout: 30_000,
  });
}

/** Opens the Permissions page of the project from its navigation. */
export async function openPermissions(page: Page, openConsole: OpenConsole, slug: string) {
  await openConsole(`/projects/${slug}`);
  await page
    .getByRole("navigation", { name: "Navigation" })
    .getByRole("link", { name: "Permissions", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Permissions", level: 1 })).toBeVisible();
}

/** A file of an extension in the changes of `dev`, as the platform holds it. */
export async function draftOf(projectId: string, name: Official, file: string) {
  const path = `packages/${keyOf(name)}/${file}`;
  return call<{ content: string; base: string; baseSha: string | null; updatedAt: string }>(
    "GET",
    `/projects/${projectId}/repository/drafts/file?branch=dev&path=${path}`,
  );
}

/** A document of the data of an extension, parsed: what a screen wrote, not what it says. */
export async function documentOf(
  projectId: string,
  name: Official,
  file: string,
): Promise<unknown> {
  return JSON.parse((await draftOf(projectId, name, `data/${file}`)).content);
}
