// The accounts in the console (ADR 0039): the screen of the first account while the tool has
// none, the screen to sign in without a session, at the address asked, and signing out.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const ADA = signedIn.account;
const noAccount = { accounts: false, account: null };
const signedOut = { accounts: true, account: null };

/** The session as the API says it, changed by what the test sends. */
function sessions(first: object) {
  let state = first;
  const sent: { path: string; body: unknown }[] = [];
  worker.use(
    http.get("*/session", () => HttpResponse.json(state)),
    http.post("*/session/first-account", async ({ request }) => {
      sent.push({ path: "first-account", body: await request.json() });
      state = signedIn;
      return HttpResponse.json(ADA, { status: 201 });
    }),
    http.post("*/session", async ({ request }) => {
      const body = (await request.json()) as { password: string };
      sent.push({ path: "sign-in", body });
      if (body.password === "too many") {
        return HttpResponse.json({ message: "Too many failed sign-ins" }, { status: 429 });
      }
      if (body.password !== "correct horse") {
        return HttpResponse.json({ message: "Wrong email or password" }, { status: 401 });
      }
      state = signedIn;
      return HttpResponse.json(ADA, { status: 201 });
    }),
    http.delete("*/session", () => {
      sent.push({ path: "sign-out", body: null });
      state = signedOut;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

describe("the first account", () => {
  it("is asked alone while the tool has none, then the page asked shows", async () => {
    const sent = sessions(noAccount);
    const screen = await renderApp("/settings");

    await expect
      .element(screen.getByRole("heading", { name: "Créer le premier compte", level: 1 }))
      .toBeVisible();
    await expect.element(screen.getByRole("navigation")).not.toBeInTheDocument();
    await screen.getByLabelText("Nom").fill("Ada Lovelace");
    await screen.getByLabelText("Adresse e-mail").fill("Ada@Example.com");
    await screen.getByLabelText("Mot de passe").fill("correct horse");
    await screen.getByRole("button", { name: "Créer le compte" }).click();

    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
    expect(sent).toEqual([
      {
        path: "first-account",
        body: { name: "Ada Lovelace", email: "ada@example.com", password: "correct horse" },
      },
    ]);
    expect(screen.router.state.location.pathname).toBe("/settings");
  });

  it("refuses a password too short, and sends nothing", async () => {
    const sent = sessions(noAccount);
    const screen = await renderApp("/");

    await screen.getByLabelText("Nom").fill("Ada");
    await screen.getByLabelText("Adresse e-mail").fill("ada@example.com");
    await screen.getByLabelText("Mot de passe").fill("short");
    await screen.getByRole("button", { name: "Créer le compte" }).click();

    await expect.element(screen.getByText("8 caractères au moins", { exact: true })).toBeVisible();
    expect(sent).toEqual([]);
  });
});

describe("signing in", () => {
  it("asks a session at the address asked, says a wrong password, then shows the page", async () => {
    const sent = sessions(signedOut);
    const screen = await renderApp("/settings");

    await expect
      .element(screen.getByRole("heading", { name: "Se connecter", level: 1 }))
      .toBeVisible();
    await screen.getByLabelText("Adresse e-mail").fill("ada@example.com");
    await screen.getByLabelText("Mot de passe").fill("wrong");
    await screen.getByRole("button", { name: "Se connecter" }).click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Adresse e-mail ou mot de passe incorrect.");

    await screen.getByLabelText("Mot de passe").fill("correct horse");
    await screen.getByRole("button", { name: "Se connecter" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
    expect(sent.map(({ path }) => path)).toEqual(["sign-in", "sign-in"]);
  });

  it("says when an address must wait", async () => {
    sessions(signedOut);
    const screen = await renderApp("/");

    await screen.getByLabelText("Adresse e-mail").fill("ada@example.com");
    await screen.getByLabelText("Mot de passe").fill("too many");
    await screen.getByRole("button", { name: "Se connecter" }).click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Trop d'essais manqués pour cette adresse : réessayez dans 15 minutes.");
  });

  it("comes back when a page is refused for want of a session", async () => {
    let state: object = signedIn;
    worker.use(
      http.get("*/session", () => HttpResponse.json(state)),
      http.get("*/projects", () => {
        // The session ended on the server: the next read of it says so.
        state = signedOut;
        return HttpResponse.json({ message: "Sign in first" }, { status: 401 });
      }),
    );
    const screen = await renderApp("/");

    await expect
      .element(screen.getByRole("heading", { name: "Se connecter", level: 1 }))
      .toBeVisible();
  });

  it("says when the session cannot be read, and reads it again", async () => {
    let fail = true;
    worker.use(
      http.get("*/session", () =>
        fail ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json(signedIn),
      ),
    );
    const screen = await renderApp("/settings");

    await expect
      .element(screen.getByText("L'outil ne parvient pas à dire si vous êtes connecté."))
      .toBeVisible();
    fail = false;
    await screen.getByRole("button", { name: "Réessayer" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
  });
});

describe("signing out", () => {
  it("closes the session and shows the screen to sign in", async () => {
    const sent = sessions(signedIn);
    const screen = await renderApp("/settings");

    await screen.getByRole("button", { name: /Ada Lovelace/ }).click();
    await screen.getByRole("menuitem", { name: "Se déconnecter" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Se connecter", level: 1 }))
      .toBeVisible();
    expect(sent).toEqual([{ path: "sign-out", body: null }]);
  });
});
