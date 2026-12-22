// The account page (R9 of the feedback of 2026-12-21): the place of the passkeys, the API keys and
// the GitHub account, apart from the preferences of this browser. Its link is in the sidebar and
// in the palette, and the preferences no longer hold what is the account's.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

function account() {
  worker.use(
    http.get("*/session", () => HttpResponse.json(signedIn)),
    http.get("*/account/passkeys", () => HttpResponse.json({ passkeys: [] })),
    http.get("*/account/api-keys", () => HttpResponse.json({ apiKeys: [] })),
    http.get("*/account/github", () => HttpResponse.json({ login: null })),
  );
}

describe("the account page", () => {
  it("says who is signed in, and holds the passkeys and the API keys, not the preferences", async () => {
    account();
    const screen = await renderApp("/account");

    await expect.element(screen.getByRole("heading", { name: "Compte", level: 1 })).toBeVisible();
    await expect
      .element(screen.getByText("Ada Lovelace · ada@example.com · Administrateur"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "Clés d'accès", level: 2 }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "Clés d'API", level: 2 }))
      .toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Se déconnecter" })).toBeVisible();

    await screen.getByRole("button", { name: /Ada Lovelace/ }).click();
    await screen.getByRole("menuitem", { name: "Préférences" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "Clés d'API", level: 2 }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("heading", { name: "Clés d'accès", level: 2 }))
      .not.toBeInTheDocument();
  });

  it("opens from the sidebar", async () => {
    account();
    const screen = await renderApp("/settings");

    await screen.getByRole("button", { name: /Ada Lovelace/ }).click();
    await screen.getByRole("menuitem", { name: "Compte" }).click();
    await expect.element(screen.getByRole("heading", { name: "Compte", level: 1 })).toBeVisible();
  });

  it("opens from the palette", async () => {
    account();
    // From the projects: the preferences have a list of their own, which is a combobox too.
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();

    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
    );
    await screen.getByRole("combobox").fill("Compte");
    await expect.element(screen.getByRole("option", { name: /Compte/ })).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("heading", { name: "Compte", level: 1 })).toBeVisible();
  });

  it("opens by its shortcut", async () => {
    account();
    const screen = await renderApp("/settings");
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();

    await userEvent.keyboard("ga");
    await expect.element(screen.getByRole("heading", { name: "Compte", level: 1 })).toBeVisible();
  });
});
