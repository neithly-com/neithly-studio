// The account page (R9 of the feedback of 2026-12-21): the place of the passkeys, the API keys and
// the GitHub account, apart from the preferences of this browser. Its link is in the sidebar and
// in the palette, and the preferences no longer hold what is the account's.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { setPreferences } from "#src/lib/preferences";
import { absolute, ago } from "#src/lib/time";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

function account() {
  worker.use(
    http.get("*/session", () => HttpResponse.json(signedIn)),
    http.get("*/session/passkeys", () => HttpResponse.json({ enabled: true })),
    http.get("*/account/passkeys", () => HttpResponse.json({ passkeys: [] })),
    http.get("*/account/api-keys", () => HttpResponse.json({ apiKeys: [] })),
    http.get("*/account/github", () => HttpResponse.json({ login: null })),
  );
}

const made = "2026-12-01T08:00:00.000Z";
const used = "2026-12-02T09:30:00.000Z";

/** One of each thing the account page dates: a session, a passkey, an API key, an event. */
function datedAccount() {
  account();
  const one = { id: "1", createdAt: made, lastUsedAt: used };
  worker.use(
    http.get("*/account/sessions", () =>
      HttpResponse.json({ sessions: [{ ...one, current: true, userAgent: null }] }),
    ),
    http.get("*/account/passkeys", () =>
      HttpResponse.json({ passkeys: [{ ...one, name: "Portable" }] }),
    ),
    http.get("*/account/api-keys", () =>
      HttpResponse.json({ apiKeys: [{ ...one, name: "CI", prefix: "nck_ab", readOnly: false }] }),
    ),
    http.get("*/account/security-log", () =>
      HttpResponse.json({
        events: [
          {
            id: "1",
            kind: "sign_in",
            detail: null,
            actorName: null,
            accountName: "Ada Lovelace",
            email: "ada@example.com",
            avatarUrl: null,
            userAgent: null,
            createdAt: made,
          },
        ],
      }),
    ),
  );
}

describe("the dates of the account page", () => {
  it.each(["relative", "absolute"] as const)("read as the preferences say (%s)", async (dates) => {
    setPreferences({ dates });
    datedAccount();
    const screen = await renderApp("/account", { keepPreferences: true });
    const linesOf = (title: string) =>
      screen
        .getByRole("region", { name: title })
        .getByRole("listitem")
        .elements()
        .map((line) => line.textContent);
    const said = (iso: string) => (dates === "relative" ? ago(iso) : absolute(iso, "local"));
    const le = dates === "relative" ? "" : "le ";

    await expect
      .poll(() => linesOf("Sessions ouvertes").join())
      .toContain(`Ouverte ${le}${said(made)} · Dernier usage ${le}${said(used)}`);
    await expect
      .poll(() => linesOf("Clés d'accès").join())
      .toContain(`Faite ${le}${said(made)} · utilisée pour la dernière fois ${le}${said(used)}`);
    await expect
      .poll(() => linesOf("Clés d'API").join())
      .toContain(`Faite ${le}${said(made)} · utilisée pour la dernière fois ${le}${said(used)}`);
    await expect.poll(() => linesOf("Activité").join()).toContain(said(made));
  });
});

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

  it("shows no passkeys while the server does not offer them", async () => {
    account();
    worker.use(http.get("*/session/passkeys", () => HttpResponse.json({ enabled: false })));
    const screen = await renderApp("/account");

    await expect
      .element(screen.getByRole("heading", { name: "Clés d'API", level: 2 }))
      .toBeVisible();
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
