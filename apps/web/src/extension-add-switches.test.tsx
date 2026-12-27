// The switches of « Ce qu'elle apporte » in the window that adds an extension (ADR 0097, #2069):
// what is turned off is sent with the add, and a locked line cannot be turned off.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";

import {
  getGetRepositoryMockHandler,
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import type { ExtensionItem, ExtensionPreview } from "#src/api/generated/api.schemas";
import { localRepository, MAIN_API, project } from "#src/test-fixtures";
import { emptyPreview } from "#src/test-preview";
import { mockApi, renderApp } from "#src/testing";

const auth: ExtensionItem = {
  id: "basic-auth",
  name: "Basic Auth",
  version: "1.1.0",
  description: "Sign in with an email and a password.",
  type: "module",
  tier: "official",
  source: {
    repository: "neithly-com/neithly-studio-extensions",
    folder: "basic-auth",
    ref: "v1.1.0",
    commit: "b".repeat(40),
    installedAt: "2026-12-20T00:30:00.000Z",
  },
  family: null,
  language: null,
  model: false,
  targets: ["nestjs"],
  planSettings: [],
  icon: null,
  banner: null,
  tools: [],
  uses: [],
};
const read = {
  branch: "main",
  devBranch: null,
  problem: null,
  changed: false,
  applications: [{ ...project.applications[0]! }],
  kinds: { [MAIN_API]: "nestjs" },
  unrecognised: [],
};
const view = (
  id: string,
  name: string,
  lock: ExtensionPreview["elements"][number]["lock"] = null,
) => ({
  id,
  kind: "route" as const,
  name,
  lock,
  off: false,
  followedBy: [],
});
const preview: ExtensionPreview = {
  ...emptyPreview,
  routes: [
    { method: "POST", path: "/auth/login" },
    { method: "POST", path: "/auth/forgot" },
  ],
  elements: [
    view("route:POST /auth/login", "POST /auth/login", "required"),
    view("route:POST /auth/forgot", "POST /auth/forgot"),
  ],
};
let current = preview;
const added: unknown[] = [];
const asked: unknown[] = [];

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler(localRepository),
  getListExtensionsMockHandler({ extensions: [auth], unread: 0 }),
  http.get("*/marketplace", () =>
    HttpResponse.json({ extensions: [], fetchedAt: null, stale: false }),
  ),
  http.get("*/projects/:projectId/extension-screens", () =>
    HttpResponse.json({ branch: "main", screens: [] }),
  ),
  http.get("*/projects/:projectId/applications", () => HttpResponse.json(read)),
  http.get("*/projects/:projectId/extensions", () =>
    HttpResponse.json({ branch: "main", extensions: [] }),
  ),
  http.post("*/projects/:projectId/extensions/:id/preview", async ({ request }) => {
    asked.push(await request.json());
    return HttpResponse.json(current);
  }),
  http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
    added.push(await request.json());
    return HttpResponse.json(
      { branch: "ext/basic-auth", files: [], extensions: ["basic-auth"] },
      { status: 201 },
    );
  }),
);

it("sends what the person turned off, and keeps what is needed locked", async () => {
  const screen = await renderApp("/extensions/basic-auth?project=boutique");
  await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
  const dialog = screen.getByRole("dialog", { name: "Ajouter Basic Auth à Boutique" });
  // The only application that fits is already chosen.
  await expect.element(dialog.getByText("2 sur 2")).toBeVisible();
  await expect.element(dialog.getByRole("switch", { name: "POST /auth/login" })).toBeDisabled();
  await dialog.getByRole("switch", { name: "POST /auth/forgot" }).click();
  await expect.element(dialog.getByText("1 sur 2")).toBeVisible();
  await expect.poll(() => asked.at(-1)).toMatchObject({ off: ["route:POST /auth/forgot"] });

  await dialog.getByRole("button", { name: "Ajouter en brouillons" }).click();
  await expect
    .element(dialog.getByText(/est ajouté en brouillons sur ext\/basic-auth/))
    .toBeVisible();
  expect(added).toEqual([expect.objectContaining({ off: ["route:POST /auth/forgot"] })]);
});

it("does not send as chosen what is off only because others are", async () => {
  current = {
    ...preview,
    routes: [...preview.routes, { method: "POST", path: "/auth/reset" }],
    elements: [
      ...preview.elements,
      { ...view("route:POST /auth/reset", "POST /auth/reset"), off: true, followedBy: ["x"] },
    ],
  };
  asked.length = 0;
  const screen = await renderApp("/extensions/basic-auth?project=boutique");
  await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
  const dialog = screen.getByRole("dialog", { name: "Ajouter Basic Auth à Boutique" });
  await expect.element(dialog.getByText("2 sur 3")).toBeVisible();
  await dialog.getByRole("switch", { name: "POST /auth/forgot" }).click();
  await expect.poll(() => asked.at(-1)).toMatchObject({ off: ["route:POST /auth/forgot"] });
});
