// What the page and the window say of an extension is about it, and by its names (#2194).
import "./styles.css";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getGetRepositoryMockHandler,
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import type { ExtensionItem, ExtensionPreview } from "#src/api/generated/api.schemas";
import { linkedRepository, MAIN_API, project, signedIn } from "#src/test-fixtures";
import { emptyPreview } from "#src/test-preview";
import { mockApi, renderApp } from "#src/testing";

const ORDERS = "acme--orders";
const item = (id: string, name: string): ExtensionItem => ({
  id,
  name,
  version: "1.0.0",
  description: "Prendre des commandes.",
  type: "module",
  tier: "community",
  source: {
    repository: id.replace("--", "/"),
    folder: "",
    ref: "v1.0.0",
    commit: "a".repeat(40),
    installedAt: "2026-12-20T01:00:00.000Z",
  },
  family: null,
  language: null,
  model: false,
  targets: ["nestjs"],
  icon: null,
  banner: null,
  tools: [],
  uses: [],
  planSettings: [],
});

const step = (key: string, name: string, action: "add" | "update" | "keep") => ({
  id: key.replace("--", "/"),
  key,
  name,
  version: "1.0.0",
  action,
  reason: "chosen" as const,
  requiredBy: [],
  follows: [],
  verified: true,
  importFrom: null,
});
const link = (extension: string, to: string, active: boolean) => ({
  extension,
  to,
  range: null,
  active,
});

const NOT_ALLOWED = "acme/orders asks for the service files";
const preview: ExtensionPreview = {
  ...emptyPreview,
  installed: "1.0.0",
  files: [{ path: `packages/${ORDERS}/src/a.ts`, change: "changed" }],
  set: [step(ORDERS, "Orders", "update"), step("acme--rights", "Rights", "keep")],
  adaptations: [
    link(ORDERS, "acme--rights", true),
    // Not in the project, then of two others that this change leaves as they are.
    link(ORDERS, "acme--profiles", false),
    link("acme--rights", "acme--teams", true),
  ],
  warnings: [NOT_ALLOWED],
  said: [
    {
      text: NOT_ALLOWED,
      message: { code: "serviceNotAllowed", id: "acme/orders", service: "files" },
    },
  ],
};

const branches = [{ name: "dev", head: "1".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" }];
const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler({
    ...linkedRepository,
    workspace: { defaultBranch: "dev", branches },
  }),
  getListExtensionsMockHandler({ extensions: [item(ORDERS, "Orders")], unread: 0 }),
  http.get("*/session", () => HttpResponse.json(signedIn)),
  http.get("*/marketplace", () =>
    HttpResponse.json({ fetchedAt: null, stale: false, extensions: [] }),
  ),
  http.get("*/projects/:projectId/applications", () =>
    HttpResponse.json({
      branch: "dev",
      devBranch: "dev",
      problem: null,
      changed: false,
      applications: project.applications,
      kinds: { [MAIN_API]: "nestjs" },
      unrecognised: [],
    }),
  ),
  http.get("*/projects/:projectId/extensions", () =>
    HttpResponse.json({
      branch: "dev",
      extensions: [
        {
          slug: ORDERS,
          id: "acme/orders",
          version: "1.0.0",
          apps: ["api"],
          settings: {},
          tables: [],
          routes: [],
          providers: [],
          overrides: {},
          reason: "chosen",
          provides: [],
          requires: [],
        },
      ],
    }),
  ),
  http.post("*/projects/:projectId/extensions/:id/preview", () => HttpResponse.json(preview)),
);

beforeEach(() => page.viewport(1280, 900));

describe("an extension the project already has", () => {
  it("lists the links of this change alone, and a service by its name", async () => {
    const screen = await renderApp(`/extensions/${ORDERS}?project=boutique`);
    await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
    const dialog = screen.getByRole("dialog");
    // So small an extension is one window: « Continuer » is there only until its preview is.
    await expect.element(dialog.getByText("Orders s'adapte à Rights.")).toBeVisible();
    expect(dialog.getByText(/s'adapte à/).elements()).toHaveLength(1);
    // Neither is new: one is updated, the other is already there.
    expect(dialog.getByText(/extensions? (est|sont) ajoutée/).elements()).toHaveLength(0);
    await expect.element(dialog.getByText(/^déjà là/)).toBeVisible();
    await expect.element(dialog.getByText(/demande le service Fichiers\./)).toBeVisible();
  });

  it("is not counted among those an add brings", async () => {
    const set = [
      step("acme--rights", "Rights", "keep"),
      step("acme--files", "Files", "update"),
      step(ORDERS, "Orders", "add"),
    ];
    worker.use(
      http.post("*/projects/:projectId/extensions/:id/preview", () =>
        HttpResponse.json({ ...preview, installed: null, set }),
      ),
    );
    const screen = await renderApp(`/extensions/${ORDERS}?project=boutique`);
    await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByText("1 extension est ajoutée.")).toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Ajouter en brouillons" }))
      .toBeVisible();
  });

  it("is not said to recognise folders, as a kind of application does", async () => {
    const screen = await renderApp(`/extensions/${ORDERS}?project=boutique&tab=brings`);
    await expect
      .element(screen.getByText("Des blocs ajoutés aux applications NestJS"))
      .toBeVisible();
    expect(screen.getByText("Reconnaît seulement les dossiers existants").elements()).toHaveLength(
      0,
    );
  });
});
