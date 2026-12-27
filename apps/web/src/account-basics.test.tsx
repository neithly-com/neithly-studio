// The basics of an account in the console (ADR 0061): profile, password, sessions, activity,
// leaving, the page of a reset link, and what an admin does to a person. The answers of the API
// are those of MSW.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const at = "2026-12-20T10:00:00.000Z";
const ADA = signedIn.account;

type Sent = { method: string; path: string; body: unknown };

/** What the page sends, kept: every change of the account answers as the API does. */
function account(session: object = signedIn) {
  const sent: Sent[] = [];
  const note = async (method: string, path: string, request: Request) => {
    const text = await request.text();
    sent.push({ method, path, body: text ? JSON.parse(text) : null });
  };
  worker.use(
    http.get("*/session", () => HttpResponse.json(session)),
    http.patch("*/account", async ({ request }) => {
      await note("PATCH", "account", request.clone());
      return HttpResponse.json({ ...ADA, ...((await request.json()) as object) });
    }),
    http.put("*/account/password", async ({ request }) => {
      await note("PUT", "password", request);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put("*/account/email", async ({ request }) => {
      await note("PUT", "email", request.clone());
      return HttpResponse.json({ ...ADA, ...((await request.json()) as object) });
    }),
    http.delete("*/account", async ({ request }) => {
      await note("DELETE", "account", request);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

describe("the profile and the password", () => {
  it("changes the name", async () => {
    const sent = account();
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Modifier Nom" }).click();
    await screen.getByLabelText("Nom", { exact: true }).fill("Ada L.");
    await screen.getByRole("button", { name: "Enregistrer le nom" }).click();
    await expect
      .poll(() => sent)
      .toEqual([{ method: "PATCH", path: "account", body: { name: "Ada L." } }]);
  });

  it("changes the address with the current password", async () => {
    const sent = account();
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Modifier Adresse e-mail" }).click();
    await screen.getByLabelText("Adresse e-mail").fill("ada@new.example");
    await screen
      .getByLabelText("Mot de passe actuel, pour confirmer le changement")
      .fill("correct horse");
    await screen.getByRole("button", { name: "Changer l'adresse" }).click();
    await expect
      .poll(() => sent)
      .toEqual([
        {
          method: "PUT",
          path: "email",
          body: { email: "ada@new.example", currentPassword: "correct horse" },
        },
      ]);
  });

  it("changes the password with the current one, and says why a weak one is refused", async () => {
    const sent = account();
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Modifier Mot de passe" }).click();
    await screen.getByLabelText("Mot de passe actuel", { exact: true }).fill("correct horse");
    await screen.getByLabelText("Nouveau mot de passe").fill("short");
    await screen.getByRole("button", { name: "Changer le mot de passe" }).click();
    // Too short: refused before anything is sent.
    expect(sent).toEqual([]);

    worker.use(
      http.put("*/account/password", () =>
        HttpResponse.json(
          { statusCode: 400, problem: "password_too_common", message: "common" },
          { status: 400 },
        ),
      ),
    );
    await screen.getByLabelText("Nouveau mot de passe").fill("password123");
    await screen.getByRole("button", { name: "Changer le mot de passe" }).click();
    await expect
      .element(screen.getByText(/de ceux que tout le monde essaie en premier/))
      .toBeVisible();
  });

  it("sends the new password and the current one", async () => {
    const sent = account();
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Modifier Mot de passe" }).click();
    await screen.getByLabelText("Mot de passe actuel", { exact: true }).fill("correct horse");
    await screen.getByLabelText("Nouveau mot de passe").fill("a brand new secret");
    await screen.getByRole("button", { name: "Changer le mot de passe" }).click();
    await expect
      .poll(() => sent)
      .toEqual([
        {
          method: "PUT",
          path: "password",
          body: { password: "a brand new secret", currentPassword: "correct horse" },
        },
      ]);
  });

  it("shows the lines as text, opens a form on Edit and closes it on Cancel", async () => {
    account();
    const screen = await renderApp("/account");
    await expect.element(screen.getByText("ada@example.com").first()).toBeVisible();
    await expect.element(screen.getByLabelText("Adresse e-mail")).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Modifier Adresse e-mail" }).click();
    await expect.element(screen.getByLabelText("Adresse e-mail")).toBeVisible();
    // The keyboard follows: into the form it opens, back to the button when it closes.
    await expect.element(screen.getByLabelText("Adresse e-mail")).toHaveFocus();
    await screen.getByRole("button", { name: "Annuler" }).click();
    await expect.element(screen.getByLabelText("Adresse e-mail")).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: "Modifier Adresse e-mail" }))
      .toHaveFocus();
  });

  it("asks no current password of an account that has none, and offers to set one", async () => {
    const sent = account({ ...signedIn, account: { ...ADA, hasPassword: false } });
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Définir un mot de passe" }).click();
    await expect.element(screen.getByText(/Ce compte n'a pas de mot de passe/)).toBeVisible();
    await expect
      .element(screen.getByLabelText("Mot de passe actuel", { exact: true }))
      .not.toBeInTheDocument();
    await screen.getByLabelText("Nouveau mot de passe").fill("a brand new secret");
    await screen.getByRole("button", { name: "Définir un mot de passe" }).click();
    await expect
      .poll(() => sent)
      .toEqual([{ method: "PUT", path: "password", body: { password: "a brand new secret" } }]);
  });

  it("shows the image that is set, with a way to remove it", async () => {
    account({ ...signedIn, account: { ...ADA, avatarUrl: "/api/avatars/x?v=1" } });
    const screen = await renderApp("/account");
    await expect.element(screen.getByRole("button", { name: "Retirer l'image" })).toBeVisible();
  });

  it("shows the initials when there is no image, and no way to remove one", async () => {
    account();
    const screen = await renderApp("/account");
    await expect.element(screen.getByRole("button", { name: "Choisir une image" })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Retirer l'image" }))
      .not.toBeInTheDocument();
  });
});

describe("the sessions, the activity and leaving", () => {
  it("lists the devices, marks this one, and signs another out", async () => {
    const sent = account();
    worker.use(
      http.get("*/account/sessions", () =>
        HttpResponse.json({
          sessions: [
            {
              id: "s-1",
              current: true,
              userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
              createdAt: at,
              lastUsedAt: at,
            },
            {
              id: "s-2",
              current: false,
              userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36",
              createdAt: at,
              lastUsedAt: null,
            },
          ],
        }),
      ),
      http.delete("*/account/sessions/:id", ({ params }) => {
        sent.push({ method: "DELETE", path: `sessions/${String(params.id)}`, body: null });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const screen = await renderApp("/account");
    await expect.element(screen.getByText(/Firefox sur Linux/)).toBeVisible();
    await expect.element(screen.getByText("Cet appareil")).toBeVisible();
    await screen.getByRole("button", { name: "Déconnecter Chrome sur Windows" }).click();
    await expect.poll(() => sent).toEqual([{ method: "DELETE", path: "sessions/s-2", body: null }]);
    // This one has no button: signing out here is « Se déconnecter ».
    await expect
      .element(screen.getByRole("button", { name: "Déconnecter Firefox sur Linux" }))
      .not.toBeInTheDocument();
  });

  it("tells the activity in words, with who did it", async () => {
    account();
    worker.use(
      http.get("*/account/security-log", () =>
        HttpResponse.json({
          events: [
            {
              id: "e-1",
              kind: "role_changed",
              email: ADA.email,
              accountName: ADA.name,
              avatarUrl: null,
              actorName: "Grace Hopper",
              detail: "reader",
              userAgent: null,
              createdAt: at,
            },
            {
              id: "e-2",
              kind: "sign_in",
              email: ADA.email,
              accountName: ADA.name,
              avatarUrl: null,
              actorName: null,
              detail: null,
              userAgent: "Firefox/130.0 Linux",
              createdAt: at,
            },
          ],
        }),
      ),
    );
    const screen = await renderApp("/account");
    await expect.element(screen.getByText(/Rôle changé en Lecteur/)).toBeVisible();
    await expect.element(screen.getByText(/par Grace Hopper/)).toBeVisible();
    await expect.element(screen.getByText("Connexion", { exact: true })).toBeVisible();
  });

  it("deletes the account after asking the password again", async () => {
    const sent = account();
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Supprimer mon compte" }).click();
    await expect
      .element(screen.getByText("Compte, sessions, clés d'accès et clés d'API"))
      .toBeVisible();
    await expect.element(screen.getByText("Ce que vous avez fait dans les projets")).toBeVisible();
    await screen.getByLabelText("Votre mot de passe").fill("correct horse");
    await screen.getByRole("button", { name: "Supprimer le compte" }).click();
    await expect
      .poll(() => sent)
      .toEqual([{ method: "DELETE", path: "account", body: { password: "correct horse" } }]);
  });

  const person = (id: string, name: string, role: string) => ({
    id,
    name,
    email: `${id}@example.com`,
    role,
    avatarUrl: null,
    createdAt: at,
    disabledAt: null,
    projects: [],
  });

  it("explains to the only admin why they cannot leave, in place of the button", async () => {
    account();
    worker.use(
      http.get("*/people", () =>
        HttpResponse.json({
          people: [person(ADA.id, "Ada", "admin"), person("grace", "Grace", "developer")],
        }),
      ),
    );
    const screen = await renderApp("/account");
    await expect.element(screen.getByText(/Vous êtes le seul administrateur/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Supprimer mon compte" }).elements()).toEqual([]);
    await screen
      .getByText(/Vous êtes le seul administrateur/)
      .getByRole("link", { name: "Administration" })
      .click();
    await expect.poll(() => screen.router.state.location.pathname).toBe("/people");
  });

  it("lets an admin leave while another one stays", async () => {
    account();
    worker.use(
      http.get("*/people", () =>
        HttpResponse.json({
          people: [person(ADA.id, "Ada", "admin"), person("grace", "Grace", "admin")],
        }),
      ),
    );
    const screen = await renderApp("/account");
    await expect
      .element(screen.getByRole("button", { name: "Supprimer mon compte" }))
      .toBeEnabled();
    expect(screen.getByText(/Vous êtes le seul administrateur/).elements()).toEqual([]);
  });

  it("counts as alone an admin whose only peer is disabled", async () => {
    account();
    worker.use(
      http.get("*/people", () =>
        HttpResponse.json({
          people: [
            { ...ADA, role: "admin", disabled: false },
            { ...ADA, id: "other", role: "admin", disabled: true },
          ],
        }),
      ),
    );
    const screen = await renderApp("/account");
    await expect.element(screen.getByText(/Vous êtes le seul admin/)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Supprimer mon compte" }))
      .not.toBeInTheDocument();
  });

  it("says why the last admin cannot leave, and keeps the account", async () => {
    account();
    worker.use(
      http.delete("*/account", () =>
        HttpResponse.json(
          { statusCode: 409, problem: "last_admin", message: "The tool needs one admin at least" },
          { status: 409 },
        ),
      ),
    );
    const screen = await renderApp("/account");
    await screen.getByRole("button", { name: "Supprimer mon compte" }).click();
    await screen.getByLabelText("Votre mot de passe").fill("correct horse");
    await screen.getByRole("button", { name: "Supprimer le compte" }).click();
    await expect.element(screen.getByText(/besoin d'un administrateur au moins/)).toBeVisible();
  });
});

describe("the page of a reset link", () => {
  const signedOut = { accounts: true, account: null };

  it("shows alone, signed out, and sets the new password", async () => {
    const sent: unknown[] = [];
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.get("*/session/password-resets/:token", () =>
        HttpResponse.json({ email: "grace@example.com" }),
      ),
      http.post("*/session/password-resets", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(ADA, { status: 201 });
      }),
    );
    const screen = await renderApp("/password-resets/tok-123");
    await expect
      .element(screen.getByRole("heading", { name: "Choisir un nouveau mot de passe", level: 1 }))
      .toBeVisible();
    await expect.element(screen.getByText(/grace@example\.com/)).toBeVisible();
    await expect.element(screen.getByRole("navigation")).not.toBeInTheDocument();
    await screen.getByLabelText("Nouveau mot de passe").fill("a brand new secret");
    await screen.getByRole("button", { name: "Définir le mot de passe" }).click();
    await expect.poll(() => sent).toEqual([{ token: "tok-123", password: "a brand new secret" }]);
  });

  it("says a link that is gone, in one way", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.get("*/session/password-resets/:token", () =>
        HttpResponse.json({ statusCode: 404, problem: "reset_invalid" }, { status: 404 }),
      ),
    );
    const screen = await renderApp("/password-resets/old");
    await expect.element(screen.getByText("Ce lien n'est plus valable.")).toBeVisible();
  });

  it("tells, on the sign-in, who to ask when the password is forgotten", async () => {
    worker.use(http.get("*/session", () => HttpResponse.json(signedOut)));
    const screen = await renderApp("/");
    await expect.element(screen.getByText(/Mot de passe oublié \?/)).toBeVisible();
  });
});

describe("what an admin does to a person", () => {
  const GRACE = {
    id: "00000000-0000-7000-8000-000000000002",
    email: "grace@example.com",
    name: "Grace Hopper",
    role: "developer",
    avatarUrl: null,
    createdAt: at,
    disabled: false,
    projectIds: [],
  };

  function people(disabled = false) {
    const sent: Sent[] = [];
    let grace = { ...GRACE, disabled };
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedIn)),
      http.get("*/people", () =>
        HttpResponse.json({
          people: [{ ...ADA, createdAt: at, disabled: false, projectIds: [] }, grace],
        }),
      ),
      http.post("*/people/:id/password-reset", async ({ request, params }) => {
        sent.push({
          method: "POST",
          path: `${String(params.id)}/password-reset`,
          body: await request.json(),
        });
        return HttpResponse.json({ token: "reset-tok", expiresAt: at }, { status: 201 });
      }),
      http.post("*/people/:id/disable", ({ params }) => {
        sent.push({ method: "POST", path: `${String(params.id)}/disable`, body: null });
        grace = { ...grace, disabled: true };
        return HttpResponse.json(grace);
      }),
      http.post("*/people/:id/enable", ({ params }) => {
        sent.push({ method: "POST", path: `${String(params.id)}/enable`, body: null });
        grace = { ...grace, disabled: false };
        return HttpResponse.json(grace);
      }),
      http.post("*/people/:id/hand-over", ({ params }) => {
        sent.push({ method: "POST", path: `${String(params.id)}/hand-over`, body: null });
        return HttpResponse.json({ ...grace, role: "admin" });
      }),
    );
    return sent;
  }

  /** Picks an action in the « … » of Grace. */
  async function act(screen: Awaited<ReturnType<typeof renderApp>>, action: string) {
    await screen.getByRole("button", { name: "Actions pour Grace Hopper" }).click();
    await screen.getByRole("menuitem", { name: action }).click();
  }

  it("makes a reset link, shows it once, and can force the reset", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    await act(screen, "Réinitialiser le mot de passe");
    await screen.getByLabelText(/Arrêter le mot de passe actuel/).click();
    await screen.getByRole("button", { name: "Faire un lien" }).click();
    await expect
      .element(screen.getByLabelText("Le lien, montré cette seule fois"))
      .toHaveTextContent(`${location.origin}/password-resets/reset-tok`);
    expect(sent).toEqual([
      { method: "POST", path: `${GRACE.id}/password-reset`, body: { force: true } },
    ]);
  });

  it("starts again when it is opened again for the same person", async () => {
    people();
    const screen = await renderApp("/people");
    await act(screen, "Réinitialiser le mot de passe");
    await screen.getByLabelText(/Arrêter le mot de passe actuel/).click();
    await screen.getByRole("button", { name: "Faire un lien" }).click();
    await expect.element(screen.getByLabelText("Le lien, montré cette seule fois")).toBeVisible();
    await screen.getByRole("button", { name: "Fermer" }).click();
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();

    await act(screen, "Réinitialiser le mot de passe");
    await expect.element(screen.getByRole("button", { name: "Faire un lien" })).toBeVisible();
    await expect.element(screen.getByLabelText(/Arrêter le mot de passe actuel/)).not.toBeChecked();
  });

  it("disables a person after a confirmation, and enables them again", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    await act(screen, "Désactiver le compte");
    await screen.getByRole("button", { name: "Désactiver", exact: true }).click();
    await expect.element(screen.getByText("Désactivé", { exact: true })).toBeVisible();
    await act(screen, "Réactiver le compte");
    await expect
      .poll(() => sent.map(({ path }) => path.split("/").at(-1)))
      .toEqual(["disable", "enable"]);
    await expect.element(screen.getByText("Désactivé", { exact: true })).not.toBeInTheDocument();
  });

  it("hands the admin role over after a confirmation, and never to oneself", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    await expect
      .element(screen.getByRole("button", { name: "Actions pour Ada Lovelace" }))
      .not.toBeInTheDocument();
    await act(screen, "Transmettre le rôle d'administrateur");
    await screen.getByRole("button", { name: "Transmettre le rôle", exact: true }).click();
    await expect
      .poll(() => sent)
      .toEqual([{ method: "POST", path: `${GRACE.id}/hand-over`, body: null }]);
  });

  it("does not offer the admin role to a disabled account, which the API refuses", async () => {
    people(true);
    const screen = await renderApp("/people");
    await screen.getByRole("button", { name: "Actions pour Grace Hopper" }).click();
    await expect
      .element(screen.getByRole("menuitem", { name: "Réactiver le compte" }))
      .toBeVisible();
    expect(
      screen.getByRole("menuitem", { name: "Transmettre le rôle d'administrateur" }).elements(),
    ).toHaveLength(0);
  });

  it("shows the activity of everyone, with who it is about", async () => {
    people();
    worker.use(
      http.get("*/people-security-log", () =>
        HttpResponse.json({
          events: [
            {
              id: "e-1",
              kind: "account_disabled",
              email: GRACE.email,
              accountName: "Grace Hopper",
              avatarUrl: null,
              actorName: "Ada Lovelace",
              detail: null,
              userAgent: null,
              createdAt: at,
            },
          ],
          total: 1,
        }),
      ),
    );
    const screen = await renderApp("/people?tab=activity");
    await expect.element(screen.getByText("Compte désactivé", { exact: true })).toBeVisible();
    // The row says whom it is about and who did it, each in its column.
    const row = screen.getByRole("row").filter({ hasText: "Compte désactivé" });
    await expect.element(row.getByRole("cell").nth(1)).toMatchTextContent(/Grace Hopper/);
    await expect.element(row.getByRole("cell").nth(3)).toMatchTextContent("Ada Lovelace");
  });
});
