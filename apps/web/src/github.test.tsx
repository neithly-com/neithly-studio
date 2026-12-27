// Signing in, linking and joining with GitHub in the console (ADR 0039): the buttons are links to
// the trip, which the API answers with redirects, and the result comes back in `?github=`.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const signedOut = { accounts: true, account: null };

const enabled = () => http.get("*/session/github", () => HttpResponse.json({ enabled: true }));

/** The page opened as GitHub's end of the trip leaves it: with its result in the address. */
function cameBack(result: string) {
  history.replaceState(null, "", `/?github=${result}`);
}

afterEach(() => history.replaceState(null, "", "/"));

describe("signing in with GitHub", () => {
  it("is a link to the trip, offered only when the tool has an OAuth App", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      enabled(),
    );
    const screen = await renderApp("/");

    await expect
      .element(screen.getByRole("link", { name: "Se connecter avec GitHub" }))
      .toHaveAttribute("href", "/api/session/github/start?intent=signin");
  });

  it("is not offered without an OAuth App", async () => {
    worker.use(http.get("*/session", () => HttpResponse.json(signedOut)));
    const screen = await renderApp("/");

    await expect
      .element(screen.getByRole("heading", { name: "Se connecter", level: 1 }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Se connecter avec GitHub" }))
      .not.toBeInTheDocument();
  });

  it("says a GitHub account nobody linked, and a trip that did not end", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      enabled(),
    );
    cameBack("unknown");
    const screen = await renderApp("/");

    // The region of the toasts is in the page too, empty: the one that says something.
    await expect
      .element(screen.getByRole("status").filter({ hasText: /\S/ }))
      .toHaveTextContent(
        "Aucun compte n'est relié à ce compte GitHub. Connectez-vous avec votre mot de passe, puis reliez GitHub dans votre compte.",
      );
  });

  it("says nothing of a result it has no words for", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      enabled(),
    );
    cameBack("<b>anything</b>");
    const screen = await renderApp("/");

    await expect
      .element(screen.getByRole("heading", { name: "Se connecter", level: 1 }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("status").filter({ hasText: /\S/ }))
      .not.toBeInTheDocument();
  });
});

describe("GitHub in the account", () => {
  it("shows the linked account, and unlinks it", async () => {
    let login: string | null = "ada-l";
    let unlinked = 0;
    worker.use(
      enabled(),
      http.get("*/account/github", () => HttpResponse.json({ login })),
      http.delete("*/account/github", () => {
        unlinked += 1;
        login = null;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const screen = await renderApp("/account");

    await expect.element(screen.getByText("Relié à ada-l")).toBeVisible();
    await screen.getByRole("button", { name: "Détacher GitHub" }).click();

    await expect.element(screen.getByText("Aucun compte GitHub n'est relié.")).toBeVisible();
    expect(unlinked).toBe(1);
  });

  it("links one by a trip, and says why an unlink was refused", async () => {
    worker.use(
      enabled(),
      http.get("*/account/github", () => HttpResponse.json({ login: "ada-l" })),
      http.delete("*/account/github", () =>
        HttpResponse.json({ message: "make a passkey first" }, { status: 409 }),
      ),
    );
    const screen = await renderApp("/account");

    await expect
      .element(screen.getByRole("link", { name: "Relier un autre compte GitHub" }))
      .toHaveAttribute("href", "/api/session/github/start?intent=link");
    await screen.getByRole("button", { name: "Détacher GitHub" }).click();
    await expect.element(screen.getByRole("alert")).toBeVisible();
  });

  it("has no section without an OAuth App", async () => {
    const screen = await renderApp("/account");

    await expect.element(screen.getByRole("heading", { name: "Compte", level: 1 })).toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "GitHub", level: 2 }))
      .not.toBeInTheDocument();
  });
});

describe("joining with GitHub", () => {
  it("is a link to the trip with the token of the invitation, and says why one ended", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.get("*/session/invitations/:token", () =>
        HttpResponse.json({ role: "reader", invitedBy: "Ada", projectCount: 0, projectNames: [] }),
      ),
      enabled(),
    );
    history.replaceState(null, "", "/invitations/tok-1234567890123456789012?github=no-email");
    const screen = await renderApp("/invitations/tok-1234567890123456789012");

    await expect
      .element(screen.getByRole("link", { name: "Rejoindre avec GitHub" }))
      .toHaveAttribute(
        "href",
        "/api/session/github/start?intent=invite&token=tok-1234567890123456789012",
      );
    await expect.element(screen.getByText(/n'a pas d'adresse e-mail/)).toBeVisible();
  });
});

describe("the words of the account and of People", () => {
  const signedInAs = () => http.get("*/session", () => HttpResponse.json(signedIn));
  const account = () => [
    signedInAs(),
    http.get("*/account/passkeys", () => HttpResponse.json({ passkeys: [] })),
    http.get("*/account/github", () => HttpResponse.json({ login: null })),
  ];
  const grace = {
    ...signedIn.account,
    id: "00000000-0000-7000-8000-000000000002",
    email: "grace@example.com",
    name: "Grace Hopper",
    role: "developer",
    createdAt: "2026-12-20T00:00:00.000Z",
    disabled: false,
    projectIds: [project.id],
  };
  const people = () => [
    signedInAs(),
    http.get("*/people", () => HttpResponse.json({ people: [grace] })),
    http.get("*/invitations", () => HttpResponse.json({ invitations: [] })),
  ];

  async function disableDialog() {
    const screen = await renderApp("/people");
    await screen.getByRole("listitem").filter({ hasText: grace.email }).click({ button: "right" });
    await screen.getByRole("menuitem", { name: "Désactiver le compte" }).click();
    return screen.getByRole("alertdialog");
  }

  it("do not name GitHub without an OAuth App", async () => {
    worker.use(...account());
    const screen = await renderApp("/account");

    await expect.element(screen.getByText(/Sans image, vos initiales s'affichent/)).toBeVisible();
    // The page alone: a toast of an earlier test may still be beside it.
    await expect.element(screen.getByRole("main")).not.toMatchTextContent(/GitHub/);
  });

  it("do not name GitHub without an OAuth App, when an account is disabled", async () => {
    worker.use(...people());
    const dialog = await disableDialog();

    await expect.element(dialog).toMatchTextContent(/clés d'accès et clés d'API/);
    await expect.element(dialog).not.toMatchTextContent(/GitHub/);
  });

  it("name GitHub with an OAuth App", async () => {
    worker.use(...account(), enabled());
    const screen = await renderApp("/account");

    await expect.element(screen.getByText(/celle de votre compte GitHub/)).toBeVisible();
  });

  it("name GitHub with an OAuth App, when an account is disabled", async () => {
    worker.use(...people(), enabled());
    const dialog = await disableDialog();

    await expect.element(dialog).toMatchTextContent(/GitHub et clés d'API/);
  });
});

describe("the words of a password that is not set", () => {
  async function passwordForm() {
    const session = { ...signedIn, account: { ...signedIn.account, hasPassword: false } };
    worker.use(
      http.get("*/session", () => HttpResponse.json(session)),
      http.get("*/account/passkeys", () => HttpResponse.json({ passkeys: [] })),
      http.get("*/account/github", () => HttpResponse.json({ login: null })),
    );
    const screen = await renderApp("/account");
    await screen
      .getByRole("region", { name: "Profil" })
      .getByRole("button", { name: /mot de passe/i })
      .click();
    return screen.getByRole("main");
  }

  it("do not name GitHub without an OAuth App", async () => {
    const main = await passwordForm();

    await expect
      .element(main)
      .toMatchTextContent(/pas de mot de passe\. Définissez-en un pour vous connecter avec/);
    await expect.element(main).not.toMatchTextContent(/GitHub/);
  });

  it("name GitHub with an OAuth App", async () => {
    worker.use(http.get("*/session/github", () => HttpResponse.json({ enabled: true })));
    const main = await passwordForm();

    await expect.element(main).toMatchTextContent(/il se connecte avec GitHub ou une clé/);
  });
});
