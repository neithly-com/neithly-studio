import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, localRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const repositoryOf = (repository: Repository) =>
  worker.use(http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)));

const statusOf = (screen: Awaited<ReturnType<typeof renderApp>>) =>
  screen.getByRole("group", { name: "État du projet" });

const SETTINGS = "/projects/boutique/settings?tab=repository";

describe("the state of a project, in the header of its pages", () => {
  it("shows a server that answers and a remote as icons alone, the whole message in their names", async () => {
    repositoryOf(linkedRepository);
    const screen = await renderApp("/projects/boutique");
    const status = statusOf(screen);

    const server = status.getByRole("button", { name: "Serveur d'exécution : prêt" });
    await expect.element(server).toBeVisible();
    // Its tooltip is the console's own, never the native `title`, which cannot be styled (R38).
    await expect.element(server).not.toHaveAttribute("title");
    await server.hover();
    await expect
      .element(screen.getByText("Serveur d'exécution : prêt", { exact: true }), { timeout: 3000 })
      .toBeVisible();
    // All is well: no word beside the icon. The remote is a row of « Activité ».
    expect(status.element().textContent).toBe("");
    await screen.getByRole("button", { name: "Activité" }).click();
    await expect
      .element(screen.getByRole("group", { name: "Dépôt distant" }))
      .toMatchTextContent(/https:\/\/github\.com\/equipe\/boutique\.git/);
  });

  it("puts the help of the page at the right of its crumbs, apart from the badges (R1)", async () => {
    repositoryOf(linkedRepository);
    const screen = await renderApp("/projects/boutique");
    const status = statusOf(screen);
    await expect.element(status).toBeVisible();

    const help = screen.getByRole("link", { name: "Ouvrir l'aide de cette page" }).element();
    const crumbs = screen.getByRole("navigation", { name: "Fil d'Ariane" }).element();
    const box = (element: Element) => element.getBoundingClientRect();
    // Against the last crumb, on its line; the badges come after it, and it is in none of them.
    expect(box(help).left).toBeGreaterThanOrEqual(box(crumbs).right);
    expect(box(help).right).toBeLessThanOrEqual(box(status.element()).left);
    expect(
      Math.abs(box(help).top + box(help).height / 2 - (box(crumbs).top + box(crumbs).height / 2)),
    ).toBeLessThan(4);
    expect(status.element().contains(help)).toBe(false);
  });

  it("opens what the execution server holds of the project, and where it is set (#492)", async () => {
    repositoryOf(linkedRepository);
    const screen = await renderApp("/projects/boutique");
    await statusOf(screen).getByRole("button", { name: "Serveur d'exécution : prêt" }).click();
    const facts = screen.getByRole("dialog", { name: "Serveur d'exécution : prêt" });
    await expect.element(facts).toBeVisible();
    const rows = [...facts.element().querySelectorAll("dt")].map((term) => [
      term.textContent,
      term.nextElementSibling?.textContent,
    ]);
    expect(rows.slice(0, 3)).toEqual([
      ["Branche par défaut", "main"],
      ["Branches", "1 branche"],
      ["Dépôt distant", "https://github.com/equipe/boutique.git"],
    ]);
    expect(rows[3]?.[0]).toBe("Dernière lecture");
    await expect
      .element(facts.getByRole("link", { name: "Réglages du dépôt" }))
      .toHaveAttribute("href", SETTINGS);
  });

  it("says a project has no repository yet, in « Activité » and not in the status", async () => {
    const screen = await renderApp("/projects/boutique");
    await screen.getByRole("button", { name: "Activité" }).click();

    const row = screen.getByRole("group", { name: "Pas de dépôt" });
    await expect.element(row).toBeVisible();
    await expect.element(row.getByRole("link")).toHaveAttribute("href", SETTINGS);
    // Without a repository, the execution server is not asked: nothing is said of it.
    await expect
      .element(screen.getByRole("group", { name: "État du projet" }))
      .not.toBeInTheDocument();
  });

  it("says the execution server does not answer, and that the code has no remote", async () => {
    repositoryOf({ ...localRepository, workspace: null });
    const screen = await renderApp("/projects/boutique");
    const status = statusOf(screen);

    await expect
      .element(
        status.getByRole("link", {
          name: /^Serveur injoignable : Le serveur d'exécution ne répond pas/,
        }),
      )
      .toHaveTextContent("Serveur injoignable");
    // No remote is worth knowing, not a problem: it is listed and does not count on the button.
    const activity = screen.getByRole("button", { name: "Activité" });
    await expect.element(activity).toBeVisible();
    await activity.click();
    await expect.element(screen.getByRole("group", { name: "Sans dépôt distant" })).toBeVisible();
  });

  it("is on the pages of an environment too, and on no page of no project", async () => {
    repositoryOf(localRepository);
    const screen = await renderApp("/projects/boutique/environments/local/settings");
    await expect.element(screen.getByRole("button", { name: "Activité" })).toBeVisible();
    await expect.element(statusOf(screen).getByRole("button")).toBeVisible();

    // The settings of the tool: a page of no project.
    await screen.router.navigate({ to: "/settings" });
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("group", { name: "État du projet" }))
      .not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activité" }).elements()).toEqual([]);
  });

  it("shows only what is wrong on a phone, an icon each", async () => {
    await browser.viewport(390, 844);
    onTestFinished(() => browser.viewport(1280, 800));
    repositoryOf(localRepository);
    const screen = await renderApp("/projects/boutique");

    // The server answers: nothing is wrong, so the status shows nothing; the rest is in « Activité ».
    await expect.element(screen.getByRole("button", { name: "Activité" })).toBeVisible();
    await expect.element(statusOf(screen)).not.toBeInTheDocument();
  });
});
