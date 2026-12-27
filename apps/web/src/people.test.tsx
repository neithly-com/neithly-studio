// The people and their invitations in the console (ADR 0039): the page of an admin, the role of
// each person and their projects (ADR 0066), their removal, the links to invite, and the page of an
// invitation, alone.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { setPreferences } from "#src/lib/preferences";
import { absolute, ago } from "#src/lib/time";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const atelier = {
  ...project,
  id: "00000000-0000-7000-8000-0000000000a2",
  slug: "atelier",
  name: "Atelier",
};
const ecole = {
  ...project,
  id: "00000000-0000-7000-8000-0000000000a3",
  slug: "ecole",
  name: "École",
};
const worker = mockApi(getListProjectsMockHandler({ projects: [project, atelier, ecole] }));

const ADA = signedIn.account;
const GRACE = {
  id: "00000000-0000-7000-8000-000000000002",
  email: "grace@example.com",
  name: "Grace Hopper",
  role: "developer",
  avatarUrl: null,
  disabled: false,
  projectIds: [project.id, atelier.id, ecole.id],
};
const at = "2026-12-20T00:00:00.000Z";
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

/** The people and the links as the API says them, changed by what the test sends. */
function people({ session = signedIn, grace = GRACE }: { session?: object; grace?: object } = {}) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  const link = { createdAt: at, expiresAt: inDays(3), createdBy: "Ada Lovelace" };
  let links = [
    { ...link, id: "inv-1", role: "reader", projectIds: [atelier.id], token: "tok-1" },
    { ...link, id: "inv-old", role: "developer", projectIds: [], token: null as string | null },
  ];
  let accounts: Record<string, unknown>[] = [
    { ...ADA, createdAt: at, disabled: false, projectIds: [] },
    { ...grace, createdAt: at },
  ];
  worker.use(
    http.get("*/session", () => HttpResponse.json(session)),
    http.get("*/people", () => HttpResponse.json({ people: accounts })),
    http.patch("*/people/:id", async ({ request, params }) => {
      const body = (await request.json()) as object;
      sent.push({ method: "PATCH", path: String(params.id), body });
      accounts = accounts.map((one) => (one.id === params.id ? { ...one, ...body } : one));
      return HttpResponse.json(accounts.find((one) => one.id === params.id));
    }),
    http.delete("*/people/:id", ({ params }) => {
      sent.push({ method: "DELETE", path: String(params.id), body: null });
      accounts = accounts.filter((one) => one.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/invitations", () => HttpResponse.json({ invitations: links })),
    http.post("*/invitations", async ({ request }) => {
      const body = (await request.json()) as { role: string; projectIds: string[] };
      sent.push({ method: "POST", path: "invitations", body });
      const made = { ...link, ...body, id: "inv-2", expiresAt: inDays(7), token: "tok-123" };
      links = [...links, made];
      return HttpResponse.json(made, { status: 201 });
    }),
    http.delete("*/invitations/:id", ({ params }) => {
      sent.push({ method: "DELETE", path: `invitations/${String(params.id)}`, body: null });
      links = links.filter((one) => one.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

type Screen = Awaited<ReturnType<typeof renderApp>>;

const rowOf = (screen: Screen, name: string) =>
  screen.getByRole("listitem").filter({ hasText: name });

describe("the people page", () => {
  it("says what each person sees, and offers nothing on one's own row", async () => {
    people();
    const screen = await renderApp("/people");
    await expect
      .element(screen.getByRole("heading", { name: "Administration", level: 1 }))
      .toBeVisible();

    const grace = rowOf(screen, "grace@example.com");
    await expect.element(grace.getByText(project.name, { exact: true })).toBeVisible();
    await expect.element(grace.getByText("Atelier")).toBeVisible();
    // Two are named, the others counted.
    await expect.element(grace.getByText("+1")).toBeVisible();
    expect(grace.getByRole("button").elements()).toHaveLength(2);

    const ada = rowOf(screen, "ada@example.com");
    await expect.element(ada.getByText("Tous les projets")).toBeVisible();
    expect(ada.getByRole("button").elements()).toHaveLength(0);
  });

  it("keeps the activity on its own tab, and the invite button on the people tab", async () => {
    people();
    const screen = await renderApp("/people");
    await expect.element(screen.getByRole("tab", { name: "Personnes" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Inviter quelqu'un" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Activité" }).elements()).toHaveLength(0);

    await screen.getByRole("tab", { name: "Activité" }).click();
    await expect.element(screen.getByText("Rien pour l'instant.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Inviter quelqu'un" }).elements()).toHaveLength(0);
    await expect.poll(() => screen.router.state.location.search).toEqual({ tab: "activity" });
  });

  it("warns of a person who has no project", async () => {
    people({ grace: { ...GRACE, projectIds: [] } });
    const screen = await renderApp("/people");
    await expect
      .element(rowOf(screen, "grace@example.com").getByText("Aucun projet"))
      .toBeVisible();
  });

  it("changes the role and the projects of a person together", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    await screen.getByRole("button", { name: "Changer l'accès de Grace Hopper" }).click();
    const dialog = screen.getByRole("dialog", { name: "Accès de Grace Hopper" });
    await expect.element(dialog.getByRole("radio", { name: "Développeur" })).toBeChecked();
    await expect.element(dialog.getByText("3 choisis")).toBeVisible();

    await dialog.getByRole("radio", { name: "Lecteur" }).click();
    await dialog.getByRole("checkbox", { name: "Atelier" }).click();
    await dialog.getByRole("button", { name: "Enregistrer" }).click();

    await expect
      .poll(() => sent)
      .toEqual([
        {
          method: "PATCH",
          path: GRACE.id,
          body: { role: "reader", projectIds: [project.id, ecole.id] },
        },
      ]);
    await expect.element(dialog).not.toBeInTheDocument();
    await expect
      .element(rowOf(screen, "grace@example.com").getByText("Atelier"))
      .not.toBeInTheDocument();
  });

  it("forgets what was changed and not saved, once closed", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    const change = screen.getByRole("button", { name: "Changer l'accès de Grace Hopper" });
    await change.click();
    const dialog = screen.getByRole("dialog", { name: "Accès de Grace Hopper" });
    await dialog.getByRole("radio", { name: "Lecteur" }).click();
    await dialog.getByRole("checkbox", { name: "Atelier" }).click();
    await expect.element(dialog.getByText("2 choisis")).toBeVisible();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect.element(dialog).not.toBeInTheDocument();

    await change.click();
    await expect.element(dialog.getByRole("radio", { name: "Développeur" })).toBeChecked();
    await expect.element(dialog.getByText("3 choisis")).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("asks for no project of an admin, who sees them all", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    await screen.getByRole("button", { name: "Changer l'accès de Grace Hopper" }).click();
    const dialog = screen.getByRole("dialog", { name: "Accès de Grace Hopper" });
    await dialog.getByRole("radio", { name: "Administrateur" }).click();
    await expect
      .element(dialog.getByText(/^Un administrateur voit tous les projets/))
      .toBeVisible();
    expect(dialog.getByRole("checkbox").elements()).toHaveLength(0);
    await dialog.getByRole("button", { name: "Enregistrer" }).click();
    await expect
      .poll(() => sent)
      .toEqual([{ method: "PATCH", path: GRACE.id, body: { role: "admin" } }]);
  });

  it("keeps what was chosen when the API refuses it, and says why", async () => {
    people();
    worker.use(
      http.patch("*/people/:id", () =>
        HttpResponse.json(
          { statusCode: 409, problem: "last_admin", message: "The tool needs one admin at least" },
          { status: 409 },
        ),
      ),
    );
    const screen = await renderApp("/people");
    await screen.getByRole("button", { name: "Changer l'accès de Grace Hopper" }).click();
    const dialog = screen.getByRole("dialog", { name: "Accès de Grace Hopper" });
    await dialog.getByRole("radio", { name: "Lecteur" }).click();
    await dialog.getByRole("button", { name: "Enregistrer" }).click();
    await expect
      .element(dialog.getByText(/^L'accès de Grace Hopper n'a pas pu être changé/))
      .toBeVisible();
    await expect.element(dialog.getByRole("radio", { name: "Lecteur" })).toBeChecked();
  });

  it("removes a person after a confirmation, from the menu a right-click opens too", async () => {
    const sent = people();
    const screen = await renderApp("/people");

    await rowOf(screen, "grace@example.com").click({ button: "right" });
    await screen.getByRole("menuitem", { name: "Retirer de l'outil" }).click();
    await expect.element(screen.getByText("Son accès à l'outil")).toBeVisible();
    await expect.element(screen.getByText("Ce qui a été fait dans les projets")).toBeVisible();
    await screen.getByRole("button", { name: "Retirer", exact: true }).click();

    await expect.poll(() => sent).toEqual([{ method: "DELETE", path: GRACE.id, body: null }]);
    await expect.element(screen.getByText("Grace Hopper")).not.toBeInTheDocument();
  });

  it("asks what a person loses before it disables their account or hands the admin role over", async () => {
    people();
    const sent: string[] = [];
    worker.use(
      http.post("*/people/:id/disable", ({ params }) => {
        sent.push(`disable ${String(params.id)}`);
        return HttpResponse.json({});
      }),
      http.post("*/people/:id/hand-over", ({ params }) => {
        sent.push(`hand-over ${String(params.id)}`);
        return HttpResponse.json({});
      }),
    );
    const screen = await renderApp("/people");

    await rowOf(screen, "grace@example.com").click({ button: "right" });
    await screen.getByRole("menuitem", { name: "Désactiver le compte" }).click();
    await expect.element(screen.getByText("Connexion", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("Ce qui a été fait dans les projets")).toBeVisible();
    await screen.getByRole("button", { name: "Désactiver", exact: true }).click();
    await expect.poll(() => sent).toEqual([`disable ${GRACE.id}`]);

    await rowOf(screen, "grace@example.com").click({ button: "right" });
    await screen.getByRole("menuitem", { name: "Transmettre le rôle d'administrateur" }).click();
    await expect.element(screen.getByText("Vous ne pourrez pas l'annuler seul.")).toBeVisible();
    await expect.element(screen.getByText("Développeur → Administrateur")).toBeVisible();
    await expect.element(screen.getByText("Administrateur → Développeur")).toBeVisible();
    await screen.getByRole("button", { name: "Transmettre le rôle" }).click();
    await expect.poll(() => sent).toEqual([`disable ${GRACE.id}`, `hand-over ${GRACE.id}`]);
  });

  it("invites on projects, found by their name, and keeps the link after", async () => {
    const sent = people();
    const screen = await renderApp("/people");

    await screen.getByRole("button", { name: "Inviter quelqu'un" }).click();
    const dialog = screen.getByRole("dialog", { name: "Inviter quelqu'un" });
    // The role is required, and no sentence under the fields says what a link is.
    await expect.element(dialog.getByText("Obligatoire")).toBeVisible();
    await expect.element(dialog.getByText(/Aucun e-mail n'est envoyé/)).not.toBeInTheDocument();
    await dialog.getByRole("searchbox", { name: "Rechercher un projet" }).fill("ecole");
    await expect.poll(() => dialog.getByRole("checkbox").elements().length).toBe(1);
    await dialog.getByRole("checkbox", { name: "École" }).click();
    await expect.element(dialog.getByText("1 choisi")).toBeVisible();
    await dialog.getByRole("button", { name: "Créer le lien" }).click();

    const ready = screen.getByRole("dialog", { name: "Le lien est prêt" });
    await expect.element(ready.getByText(`${location.origin}/invitations/tok-123`)).toBeVisible();
    expect(sent).toEqual([
      {
        method: "POST",
        path: "invitations",
        body: { role: "developer", projectIds: [ecole.id] },
      },
    ]);
    await ready.getByRole("button", { name: "Fermer" }).last().click();
    await expect.element(ready).not.toBeInTheDocument();
    // Closed, the link is still there to be given again.
    await expect.element(screen.getByText(`${location.origin}/invitations/tok-123`)).toBeVisible();
  });

  it("makes one link for a double click on Create the link (G45)", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    await screen.getByRole("button", { name: "Inviter quelqu'un" }).click();
    const dialog = screen.getByRole("dialog", { name: "Inviter quelqu'un" });
    await dialog.getByRole("button", { name: "Créer le lien" }).dblClick();
    await expect.element(screen.getByRole("dialog", { name: "Le lien est prêt" })).toBeVisible();
    expect(sent.filter((one) => (one as { method: string }).method === "POST")).toHaveLength(1);
  });

  it("says what a waiting link gives, who made it, and copies it again", async () => {
    people();
    const screen = await renderApp("/people");
    const row = screen
      .getByRole("region", { name: /^Invitations en attente/ })
      .getByRole("listitem")
      .filter({ hasText: "Invitation Lecteur" });
    await expect.element(row.getByText("Atelier")).toBeVisible();
    // Its date as the preferences say dates: relative at first.
    await expect
      .element(row.getByText(`Créée par Ada Lovelace ${ago(at)} · expire dans 3 jours`))
      .toBeVisible();
    await expect.element(row.getByText(`${location.origin}/invitations/tok-1`)).toBeVisible();
    await row.getByRole("button", { name: /^Copier le lien/ }).click();
    await expect.element(row.getByText("Copié")).toBeVisible();
  });

  it("gives the whole date of a waiting link when the preferences ask for absolute dates", async () => {
    setPreferences({ dates: "absolute" });
    people();
    const screen = await renderApp("/people", { keepPreferences: true });
    await expect
      .element(
        screen
          .getByText(`Créée par Ada Lovelace le ${absolute(at, "local")} · expire dans 3 jours`, {
            exact: true,
          })
          .first(),
      )
      .toBeVisible();
  });

  it("says that a link of before the update cannot be shown, and revokes it", async () => {
    const sent = people();
    const screen = await renderApp("/people");
    const row = screen
      .getByRole("region", { name: /^Invitations en attente/ })
      .getByRole("listitem")
      .filter({ hasText: "Invitation Développeur" });
    await expect.element(row.getByText(/^Ce lien date d'avant la mise à jour/)).toBeVisible();
    await expect.element(row.getByRole("button", { name: /^Copier/ })).not.toBeInTheDocument();
    await row.getByRole("button", { name: /^Révoquer l'invitation Développeur/ }).click();
    // A link that is gone cannot be given back: nothing is sent before the question is answered.
    const dialog = screen.getByRole("alertdialog");
    await expect.element(dialog.getByText("Révoquer l'invitation Développeur ?")).toBeVisible();
    await expect.element(dialog.getByText("Le lien de cette invitation")).toBeVisible();
    await expect.element(dialog.getByText("Comptes et autres invitations")).toBeVisible();
    expect(sent).toEqual([]);
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(sent).toEqual([]);
    await row.getByRole("button", { name: /^Révoquer l'invitation Développeur/ }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Révoquer" }).click();
    await expect
      .poll(() => sent)
      .toEqual([{ method: "DELETE", path: "invitations/inv-old", body: null }]);
    await expect.element(row).not.toBeInTheDocument();
  });

  it("is not shown to someone who is not an admin", async () => {
    people({ session: { ...signedIn, account: { ...ADA, role: "reader" } } });
    const screen = await renderApp("/people");

    await expect
      .element(screen.getByText("Seul un administrateur peut voir les personnes."))
      .toBeVisible();
    await expect.element(screen.getByText("Grace Hopper")).not.toBeInTheDocument();
  });
});

describe("the page of an invitation", () => {
  const signedOut = { accounts: true, account: null };

  it("shows alone, signed out, and joins with the link", async () => {
    const sent: unknown[] = [];
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.get("*/session/invitations/:token", () =>
        HttpResponse.json({
          role: "reader",
          invitedBy: "Ada Lovelace",
          projectCount: 0,
          projectNames: [],
        }),
      ),
      http.post("*/session/invitations", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(ADA, { status: 201 });
      }),
    );
    const screen = await renderApp("/invitations/tok-123");

    await expect
      .element(screen.getByRole("heading", { name: "Rejoindre l'outil", level: 1 }))
      .toBeVisible();
    await expect.element(screen.getByRole("navigation")).not.toBeInTheDocument();
    await screen.getByLabelText("Nom").fill("Grace Hopper");
    await screen.getByLabelText("Adresse e-mail").fill("grace@example.com");
    await screen.getByLabelText("Mot de passe").fill("correct horse");
    await screen.getByRole("button", { name: "Rejoindre" }).click();

    await expect
      .poll(() => sent)
      .toEqual([
        {
          token: "tok-123",
          name: "Grace Hopper",
          email: "grace@example.com",
          password: "correct horse",
        },
      ]);
  });

  it.each([
    [["Boutique"], 1, "Ada Lovelace vous invite à rejoindre le projet « Boutique » comme Lecteur."],
    [
      ["Boutique", "École"],
      2,
      "Ada Lovelace vous invite à rejoindre les projets « Boutique » et « École » comme Lecteur.",
    ],
    [
      ["Atelier", "Boutique", "École"],
      3,
      "Ada Lovelace vous invite à rejoindre les projets « Atelier », « Boutique » et « École » comme Lecteur.",
    ],
    [
      ["Atelier", "Boutique", "École"],
      10,
      "Ada Lovelace vous invite à rejoindre les projets « Atelier », « Boutique » et 8 autres projets comme Lecteur.",
    ],
    [
      ["Atelier", "Boutique", "École"],
      4,
      "Ada Lovelace vous invite à rejoindre les projets « Atelier », « Boutique » et 2 autres projets comme Lecteur.",
    ],
    [[], 0, "Ada Lovelace vous invite à rejoindre l'outil comme Lecteur."],
  ])(
    "says who invites and to which projects, never the whole list (%j of %i)",
    async (names, count, said) => {
      worker.use(
        http.get("*/session", () => HttpResponse.json(signedOut)),
        http.get("*/session/invitations/:token", () =>
          HttpResponse.json({
            role: "reader",
            invitedBy: "Ada Lovelace",
            projectCount: count,
            projectNames: names,
          }),
        ),
      );
      const screen = await renderApp("/invitations/tok-123");

      await expect.element(screen.getByText(said, { exact: false })).toBeVisible();
    },
  );

  it("says a link that is gone", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.get("*/session/invitations/:token", () =>
        HttpResponse.json({ message: "Not found" }, { status: 404 }),
      ),
    );
    const screen = await renderApp("/invitations/old");

    await expect.element(screen.getByText("Ce lien n'est plus valable.")).toBeVisible();
  });
});
