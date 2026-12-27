// The API keys of the account page (ADR 0051): the list, the key shown once when it is made, and
// the revocation. The API's answers are those of MSW.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const at = "2026-12-20T00:00:00.000Z";

function keys() {
  let list = [
    {
      id: "k-1",
      name: "Laptop",
      prefix: "nck_abcdef",
      readOnly: false,
      createdAt: at,
      lastUsedAt: null as string | null,
    },
  ];
  const sent: unknown[] = [];
  worker.use(
    http.get("*/session", () => HttpResponse.json(signedIn)),
    http.get("*/account/api-keys", () => HttpResponse.json({ apiKeys: list })),
    http.post("*/account/api-keys", async ({ request }) => {
      const body = (await request.json()) as { name: string; readOnly: boolean };
      sent.push(body);
      const made = { id: "k-2", prefix: "nck_ghijkl", createdAt: at, lastUsedAt: null, ...body };
      list = [...list, made];
      return HttpResponse.json({ ...made, key: "nck_ghijklSECRET" }, { status: 201 });
    }),
    http.delete("*/account/api-keys/:id", ({ params }) => {
      sent.push({ revoked: params.id });
      list = list.filter((one) => one.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

describe("the API keys of the account", () => {
  it("says that a key opens the whole API, and makes one that reads and writes by default", async () => {
    const sent = keys();
    const screen = await renderApp("/account");
    await expect
      .element(screen.getByText(/ouvre toute l'API de l'outil, pas seulement le serveur MCP/))
      .toBeVisible();
    // The name is required: its tag is at the right of its label.
    await expect.element(screen.getByText("Obligatoire")).toBeVisible();
    await screen.getByLabelText("Nom de la clé d'API").fill("Robot");
    await screen.getByRole("button", { name: "Faire une clé d'API" }).click();
    await expect.poll(() => sent).toEqual([{ name: "Robot", readOnly: false }]);
  });

  it("lists them, makes a read only one and shows its text until it is closed, and revokes one", async () => {
    const sent = keys();
    const screen = await renderApp("/account");

    await expect.element(screen.getByText("Laptop")).toBeVisible();
    await screen.getByLabelText("Nom de la clé d'API").fill("Assistant");
    // Read and write by default; the one other choice is read only.
    await expect.element(screen.getByLabelText("Ce que la clé peut faire")).toHaveValue("write");
    await screen.getByLabelText("Ce que la clé peut faire").selectOptions("read");
    await screen.getByRole("button", { name: "Faire une clé d'API" }).click();

    await expect.element(screen.getByText("nck_ghijklSECRET")).toBeVisible();
    expect(sent).toEqual([{ name: "Assistant", readOnly: true }]);
    await expect.element(screen.getByText("lecture seule")).toBeVisible();

    // The box that shows the text closes by its cross, and the text does not come back.
    await screen.getByRole("button", { name: "Fermer" }).click();
    await expect.element(screen.getByText("nck_ghijklSECRET")).not.toBeInTheDocument();

    await screen.getByRole("button", { name: "Révoquer la clé d'API Laptop" }).click();
    await expect.element(screen.getByText("Laptop")).not.toBeInTheDocument();
    expect(sent.at(-1)).toEqual({ revoked: "k-1" });
  });
});
