// The switches of the Settings tab (#2069): what the branch has is read at once, what is turned off
// is sent when the change is applied, and a table that exists keeps its data until that is built.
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

const AUTH = "acme--auth";
const extension: ExtensionItem = {
  id: AUTH,
  name: "Auth",
  version: "1.0.0",
  description: "Se connecter par e-mail.",
  type: "module",
  tier: "community",
  source: {
    repository: "acme/auth",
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
};

const view = (id: string, kind: ExtensionPreview["elements"][number]["kind"], name: string) => ({
  id,
  kind,
  name,
  lock: null,
  off: false,
  followedBy: [],
});
const preview: ExtensionPreview = {
  ...emptyPreview,
  installed: "1.0.0",
  routes: [
    { method: "POST", path: "/auth/login" },
    { method: "POST", path: "/auth/forgot" },
  ],
  tables: ["auth_users"],
  elements: [
    view("route:POST /auth/login", "route", "POST /auth/login"),
    view("route:POST /auth/forgot", "route", "POST /auth/forgot"),
    view("table:auth_users", "table", "auth_users"),
  ],
};
const asked: unknown[] = [];
const applied: unknown[] = [];
const branches = [{ name: "dev", head: "1".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" }];
const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler({
    ...linkedRepository,
    workspace: { defaultBranch: "dev", branches },
  }),
  getListExtensionsMockHandler({ extensions: [extension], unread: 0 }),
  http.get("*/session", () => HttpResponse.json(signedIn)),
  http.get("*/marketplace", () =>
    HttpResponse.json({ fetchedAt: null, stale: false, extensions: [] }),
  ),
  http.get("*/projects/:projectId/extension-screens", () =>
    HttpResponse.json({ branch: "dev", screens: [] }),
  ),
  http.get("*/projects/:projectId/services", () =>
    HttpResponse.json({ branch: "dev", services: [] }),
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
  http.post("*/projects/:projectId/extensions/:id/preview", async ({ request }) => {
    asked.push(await request.json());
    return HttpResponse.json(preview);
  }),
  http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
    applied.push(await request.json());
    return HttpResponse.json({ branch: "dev", files: [], extensions: [AUTH] }, { status: 201 });
  }),
);

beforeEach(async () => {
  asked.length = 0;
  applied.length = 0;
  worker.use(
    http.get("*/projects/:projectId/extensions", () =>
      HttpResponse.json({
        branch: "dev",
        extensions: [
          {
            slug: AUTH,
            id: "acme/auth",
            version: "1.0.0",
            apps: ["api"],
            settings: {},
            tables: ["auth_users"],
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
  );
  await page.viewport(1280, 900);
});

describe("the switches of the Settings tab", () => {
  it("lists what the extension brings, keeps a table that exists, and sends what is turned off", async () => {
    const screen = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    await expect.element(screen.getByText("Ce qu'elle apporte à ce projet")).toBeVisible();
    await expect.element(screen.getByText("2 sur 2")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Appliquer en brouillons" }))
      .toBeDisabled();
    await expect.element(screen.getByRole("switch", { name: "auth_users" })).toBeDisabled();
    await screen.getByRole("switch", { name: "POST /auth/forgot" }).click();
    await expect.element(screen.getByText("1 sur 2")).toBeVisible();
    await expect.poll(() => asked.at(-1)).toMatchObject({ off: ["route:POST /auth/forgot"] });
    const apply = screen.getByRole("button", { name: "Appliquer en brouillons" });
    await expect.element(apply).toBeEnabled();
    await apply.click();
    await expect
      .poll(() => applied)
      .toEqual([expect.objectContaining({ off: ["route:POST /auth/forgot"] })]);
    // Written, it is the new start: nothing is left to apply.
    await expect.element(apply).toBeDisabled();
  });

  it("changes nothing when the switch is put back", async () => {
    const screen = await renderApp(`/extensions/${AUTH}?project=boutique&tab=settings`);
    const forgot = screen.getByRole("switch", { name: "POST /auth/forgot" });
    await forgot.click();
    await forgot.click();
    await expect
      .element(screen.getByRole("button", { name: "Appliquer en brouillons" }))
      .toBeDisabled();
  });
});
