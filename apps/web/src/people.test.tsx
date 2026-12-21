// The people and their invitations in the console (ADR 0039): the page of an admin, the role of
// each person, their removal, the links to invite, and the page of an invitation, alone.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const ADA = signedIn.account;
const GRACE = {
  id: "00000000-0000-7000-8000-000000000002",
  email: "grace@example.com",
  name: "Grace Hopper",
  role: "developer",
};
const at = "2026-12-20T00:00:00.000Z";

/** The people and the links as the API says them, changed by what the test sends. */
function people(session: object = signedIn) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  let links = [
    { id: "inv-1", role: "reader", createdAt: at, expiresAt: "2026-12-27T00:00:00.000Z" },
  ];
  let accounts = [
    { ...ADA, createdAt: at },
    { ...GRACE, createdAt: at },
  ];
  worker.use(
    http.get("*/session", () => HttpResponse.json(session)),
    http.get("*/people", () => HttpResponse.json({ people: accounts })),
    http.patch("*/people/:id", async ({ request, params }) => {
      const body = (await request.json()) as { role: string };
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
      const body = (await request.json()) as { role: string };
      sent.push({ method: "POST", path: "invitations", body });
      const made = { id: "inv-2", role: body.role, createdAt: at, expiresAt: at, token: "tok-123" };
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

describe("the people page", () => {
  it("lists the people and changes a role", async () => {
    const sent = people();
    const screen = await renderApp("/people");

    await expect
      .element(screen.getByRole("heading", { name: "Personnes", level: 1 }))
      .toBeVisible();
    await expect.element(screen.getByText("Grace Hopper")).toBeVisible();
    await screen.getByLabelText("Rôle de Grace Hopper").selectOptions("reader");

    await expect
      .poll(() => sent)
      .toEqual([{ method: "PATCH", path: GRACE.id, body: { role: "reader" } }]);
  });

  it("removes a person after a confirmation", async () => {
    const sent = people();
    const screen = await renderApp("/people");

    await screen.getByRole("button", { name: "Retirer Grace Hopper" }).click();
    await screen.getByRole("button", { name: "Retirer", exact: true }).click();

    await expect.poll(() => sent).toEqual([{ method: "DELETE", path: GRACE.id, body: null }]);
    await expect.element(screen.getByText("Grace Hopper")).not.toBeInTheDocument();
  });

  it("makes a link for a role, shows it once, and revokes a link that waits", async () => {
    const sent = people();
    const screen = await renderApp("/people");

    await screen.getByLabelText("Rôle de la personne").selectOptions("developer");
    await screen.getByRole("button", { name: "Faire un lien" }).click();
    await expect
      .element(screen.getByLabelText("Le lien, montré cette seule fois"))
      .toHaveTextContent(`${location.origin}/invitations/tok-123`);
    // Copied: the box closes by its cross, and the link is gone for good.
    await screen.getByRole("button", { name: "Fermer" }).click();
    await expect
      .element(screen.getByLabelText("Le lien, montré cette seule fois"))
      .not.toBeInTheDocument();

    await screen.getByRole("button", { name: /^Révoquer le lien de Lecteur/ }).click();
    await expect
      .poll(() => sent.map(({ method, path }) => `${method} ${path}`))
      .toEqual(["POST invitations", "DELETE invitations/inv-1"]);
    expect(sent[0]?.body).toEqual({ role: "developer" });
  });

  it("is not shown to someone who is not an admin", async () => {
    people({ ...signedIn, account: { ...ADA, role: "reader" } });
    const screen = await renderApp("/people");

    await expect.element(screen.getByText("Seul un admin peut voir les personnes.")).toBeVisible();
    await expect.element(screen.getByText("Grace Hopper")).not.toBeInTheDocument();
  });
});

describe("the page of an invitation", () => {
  const signedOut = { accounts: true, account: null };

  it("shows alone, signed out, and joins with the link", async () => {
    const sent: unknown[] = [];
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.get("*/session/invitations/:token", () => HttpResponse.json({ role: "reader" })),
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
