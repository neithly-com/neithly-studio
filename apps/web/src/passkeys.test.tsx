// The passkeys in the console (ADR 0039): the button to sign in with one, and the section of the
// account page that makes and removes them. The authenticator is the browser's: its answers are
// given here, the API's are those of MSW.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const authenticator = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => true,
  ...authenticator,
}));

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const signedOut = { accounts: true, account: null };
const at = "2026-12-20T00:00:00.000Z";
const options = { challengeId: "c-1", options: { challenge: "abc" } };

beforeEach(() => {
  worker.use(http.get("*/session/passkeys", () => HttpResponse.json({ enabled: true })));
  authenticator.startAuthentication.mockReset();
  authenticator.startRegistration.mockReset();
});

describe("signing in with a passkey", () => {
  it("asks the authenticator, sends its answer, and shows the page", async () => {
    let state: object = signedOut;
    const sent: unknown[] = [];
    authenticator.startAuthentication.mockResolvedValue({ id: "cred-1" });
    worker.use(
      http.get("*/session", () => HttpResponse.json(state)),
      http.post("*/session/passkeys/options", () => HttpResponse.json(options)),
      http.post("*/session/passkeys", async ({ request }) => {
        sent.push(await request.json());
        state = signedIn;
        return HttpResponse.json(signedIn.account, { status: 201 });
      }),
    );
    const screen = await renderApp("/account");

    await screen.getByRole("button", { name: "Se connecter avec une clé d'accès" }).click();

    await expect.element(screen.getByRole("heading", { name: "Compte", level: 1 })).toBeVisible();
    expect(authenticator.startAuthentication).toHaveBeenCalledWith({
      optionsJSON: options.options,
    });
    expect(sent).toEqual([{ challengeId: "c-1", response: { id: "cred-1" } }]);
  });

  it("says a passkey closed, and one the tool does not know", async () => {
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedOut)),
      http.post("*/session/passkeys/options", () => HttpResponse.json(options)),
      http.post("*/session/passkeys", () =>
        HttpResponse.json({ message: "Wrong email or password" }, { status: 401 }),
      ),
    );
    const screen = await renderApp("/account");
    const button = screen.getByRole("button", { name: "Se connecter avec une clé d'accès" });

    authenticator.startAuthentication.mockRejectedValueOnce(
      Object.assign(new Error("closed"), { name: "NotAllowedError" }),
    );
    await button.click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("La clé d'accès n'a pas été utilisée.");

    authenticator.startAuthentication.mockResolvedValueOnce({ id: "cred-2" });
    await button.click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "Aucune clé d'accès de cet outil n'a répondu. Connectez-vous avec votre mot de passe.",
      );
  });
});

describe("the passkeys of the account", () => {
  function passkeys() {
    let list = [{ id: "pk-1", name: "Laptop", createdAt: at, lastUsedAt: null as string | null }];
    const sent: unknown[] = [];
    worker.use(
      http.get("*/session", () => HttpResponse.json(signedIn)),
      http.get("*/account/passkeys", () => HttpResponse.json({ passkeys: list })),
      http.post("*/account/passkeys/options", () => HttpResponse.json(options)),
      http.post("*/account/passkeys", async ({ request }) => {
        const body = (await request.json()) as { name: string };
        sent.push(body);
        const made = { id: "pk-2", name: body.name, createdAt: at, lastUsedAt: null };
        list = [...list, made];
        return HttpResponse.json(made, { status: 201 });
      }),
      http.delete("*/account/passkeys/:id", ({ params }) => {
        sent.push({ removed: params.id });
        list = list.filter((one) => one.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    return sent;
  }

  it("lists them, makes one under a name, and removes one", async () => {
    const sent = passkeys();
    authenticator.startRegistration.mockResolvedValue({ id: "cred-3" });
    const screen = await renderApp("/account");

    await expect.element(screen.getByText("Laptop")).toBeVisible();
    await screen.getByLabelText("Nom de la clé").fill("Phone");
    await screen.getByRole("button", { name: "Faire une clé d'accès" }).click();
    await expect.element(screen.getByText("Phone")).toBeVisible();
    expect(sent).toEqual([{ challengeId: "c-1", name: "Phone", response: { id: "cred-3" } }]);

    await screen.getByRole("button", { name: "Retirer la clé d'accès Laptop" }).click();
    await expect.element(screen.getByText("Laptop")).not.toBeInTheDocument();
    expect(sent.at(-1)).toEqual({ removed: "pk-1" });
  });

  it("says a request the person closed, and makes nothing", async () => {
    const sent = passkeys();
    authenticator.startRegistration.mockRejectedValue(
      Object.assign(new Error("closed"), { name: "NotAllowedError" }),
    );
    const screen = await renderApp("/account");

    await screen.getByLabelText("Nom de la clé").fill("Phone");
    await screen.getByRole("button", { name: "Faire une clé d'accès" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "La clé d'accès n'a pas été faite : la demande a été fermée ou a pris fin.",
      );
    expect(sent).toEqual([]);
  });
});
