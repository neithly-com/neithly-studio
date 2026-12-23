import "./styles.css";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { mockApi, renderApp } from "#src/testing";

mockApi();

describe("the help on versions", () => {
  it("says how the versions of a workflow work (ADR 0022)", async () => {
    const screen = await renderApp("/help/versions");

    await expect
      .element(screen.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Comment marchent les versions");
    await expect.element(screen.getByRole("heading", { level: 2 }).first()).toBeVisible();
    const sections = screen
      .getByRole("heading", { level: 2 })
      .elements()
      .map((heading) => heading.textContent);
    expect(sections).toEqual([
      "Un run garde sa version",
      "Quand un changement demande une nouvelle version",
      "Ce que fait l'outil",
      "Les états d'une version",
      "Un run bloqué",
    ]);
    expect(document.title).toBe("Comment marchent les versions · Aide");
  });
});

describe("the user guide (#567)", () => {
  it("opens from the sidebar, in the language of the console", async () => {
    const screen = await renderApp("/");

    await screen.getByRole("link", { name: "Guide" }).click();

    await expect
      .element(screen.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Guide d'utilisation");
    expect(document.title).toBe("Guide d'utilisation");
  });

  it("shows a page with its sections, and keeps its links to the others in the console", async () => {
    const screen = await renderApp("/help/first-project");

    await expect
      .element(screen.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Votre premier projet");
    await expect
      .element(screen.getByRole("heading", { level: 2, name: "1. Créer le projet" }))
      .toHaveAttribute("id", "1-create-the-project");
    expect(document.title).toBe("Votre premier projet · Aide");

    await screen.getByRole("link", { name: "Le mettre en production" }).click();

    await expect
      .element(screen.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Environnements");
    expect(screen.router.state.location.pathname).toBe("/help/environments");
    expect(screen.router.state.location.hash).toBe("staging-and-production");
  });

  it("shows it in English, the language by default", async () => {
    const screen = await renderApp("/help/runs", { language: "default" });

    await expect
      .element(screen.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Runs and monitoring");
  });

  it("says a page that the guide does not have is not found", async () => {
    const screen = await renderApp("/help/nothing-here");

    await expect
      .element(screen.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Page introuvable");
  });

  it("opens the section of a page from the « ? » of its header", async () => {
    const screen = await renderApp("/projects/boutique/editor");

    await screen.getByRole("link", { name: "Ouvrir l'aide de cette page" }).click();

    await expect.element(screen.getByRole("heading", { level: 1 })).toHaveTextContent("L'éditeur");
    expect(screen.router.state.location.pathname).toBe("/help/editor");
  });
});

describe("the guide as a documentation site (R13)", () => {
  it("lists its pages by group, the one shown marked", async () => {
    const screen = await renderApp("/help/editor");

    const contents = screen.getByRole("navigation", { name: "Sommaire du guide" });
    await expect
      .element(contents.getByRole("link", { name: "L'éditeur" }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(contents.getByRole("link", { name: "Accueil" }))
      .not.toHaveAttribute("aria-current");
    await contents.getByRole("button", { name: "Aller plus loin" }).click();
    await contents.getByRole("link", { name: "Comment marchent les versions" }).click();
    expect(screen.router.state.location.pathname).toBe("/help/versions");
  });

  it("leads to the pages before and after", async () => {
    const screen = await renderApp("/help/first-project");

    await expect.element(screen.getByRole("link", { name: /Précédent/ })).toBeVisible();
    await screen.getByRole("link", { name: /Suivant/ }).click();

    expect(screen.router.state.location.pathname).toBe("/help/projects");
  });

  it("finds a section without its accents, and opens it", async () => {
    const screen = await renderApp("/help");

    await screen.getByRole("button", { name: "Rechercher dans le guide" }).click();
    await screen.getByRole("combobox", { name: "Rechercher dans le guide" }).fill("fusionner des");
    await screen
      .getByRole("group", { name: /Commiter/ })
      .getByRole("option", { name: /^Fusionner des branches/ })
      .click();

    expect(screen.router.state.location.hash).toBe("merge-branches");
  });

  it("opens its search with « / », and says when nothing holds the words", async () => {
    const screen = await renderApp("/help/runs");
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    await userEvent.keyboard("/");
    const field = screen.getByRole("combobox", { name: "Rechercher dans le guide" });
    await expect.element(field).toHaveValue("");
    await field.fill("xyzzy");

    await expect
      .element(screen.getByRole("status").filter({ hasText: "Aucune section" }))
      .toBeVisible();
  });

  it("keeps its contents in a drawer on a phone", async () => {
    await page.viewport(390, 800);
    const screen = await renderApp("/help/runs");

    await screen.getByRole("button", { name: "Sommaire du guide" }).click();
    await screen.getByRole("button", { name: "Démarrer" }).click();
    await screen.getByRole("link", { name: "Installation" }).click();

    expect(screen.router.state.location.pathname).toBe("/help/installation");
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
  });

  it("draws where to start as cards, each leading to its page", async () => {
    const screen = await renderApp("/help");

    await screen.getByRole("link", { name: /d'une page vide à un workflow qui tourne/ }).click();

    expect(screen.router.state.location.pathname).toBe("/help/first-project");
  });

  it("lists the sections of the page, the one being read marked", async () => {
    await page.viewport(1440, 900);
    const screen = await renderApp("/help/first-project");

    const sections = screen.getByRole("navigation", { name: "Sur cette page" });
    await expect
      .element(sections.getByRole("link", { name: "1. Créer le projet" }))
      .toHaveAttribute("aria-current", "location");
    await sections.getByRole("link", { name: "3. Commiter" }).click();

    expect(screen.router.state.location.hash).toBe("3-commit");
  });

  it("has a tab per part, and unfolds the group of the page read", async () => {
    const screen = await renderApp("/help/guides/retry-a-step");

    const contents = screen.getByRole("navigation", { name: "Sommaire du guide" });
    await expect
      .element(contents.getByRole("tab", { name: "Guides" }))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(contents.getByRole("button", { name: "Workflows" }))
      .toHaveAttribute("aria-expanded", "true");
    await contents.getByRole("tab", { name: "Référence" }).click();
    await contents.getByRole("link", { name: "Les commandes" }).click();

    expect(screen.router.state.location.pathname).toBe("/help/reference/commands");
  });

  it("groups what is found by page, and says how much there is", async () => {
    const screen = await renderApp("/help");

    await screen.getByRole("button", { name: "Rechercher dans le guide" }).click();
    await screen.getByRole("combobox", { name: "Rechercher dans le guide" }).fill("pare-feu");

    await expect
      .element(screen.getByRole("status").filter({ hasText: "passage" }))
      .toHaveTextContent("1 passage dans 1 page");
    await expect.element(screen.getByRole("group", { name: /Environnements/ })).toBeVisible();
  });

  it("shows the images of a page, each one enlarged once pressed", async () => {
    const screen = await renderApp("/help/functions");

    await screen.getByRole("button", { name: /^Agrandir l'image : Le menu/ }).click();
    await expect.element(screen.getByRole("dialog")).toBeVisible();
    await screen.getByRole("button", { name: "Fermer l'image" }).click();

    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
  });
});
