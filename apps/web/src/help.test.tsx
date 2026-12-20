import "./styles.css";
import { describe, expect, it } from "vitest";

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
