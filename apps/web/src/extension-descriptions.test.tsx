// The description of an extension, in the language of the console (ADR 0099): its translation on the
// card, on the page, in the search and in the import, else the sentence its author wrote.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import {
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import type { ExtensionItem, Marketplace } from "#src/api/generated/api.schemas";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const FRENCH = "Une API en Python, avec Django.";

const django: ExtensionItem = {
  id: "django",
  name: "Django",
  version: "1.0.0",
  description: "A Python API with Django.",
  descriptions: { fr: FRENCH },
  type: "app-kind",
  tier: "community",
  source: {
    repository: "someone/extensions",
    folder: "django",
    ref: "v1.0.0",
    commit: "a".repeat(40),
    installedAt: "2026-12-20T01:00:00.000Z",
  },
  family: "api",
  language: "python",
  model: true,
  targets: [],
  planSettings: [],
  icon: null,
  banner: null,
  tools: [],
  uses: [],
};
const plain: ExtensionItem = {
  ...django,
  id: "flask",
  name: "Flask",
  description: "A small Python API.",
  descriptions: undefined,
};

const basic: Marketplace["extensions"][number] = {
  id: "neithly-com/basic-auth",
  key: "neithly-com--basic-auth",
  kind: "module",
  name: "Basic Auth",
  description: "Sign in with an email and a password.",
  descriptions: { fr: "Connexion par e-mail." },
  author: "neithly-com",
  categories: ["auth"],
  license: "MIT",
  homepage: null,
  repository: "neithly-com/neithly-studio-extensions",
  path: "modules/basic-auth",
  icon: null,
  badges: ["official"],
  installs: null,
  latest: "1.0.0",
  offered: "1.0.0",
  installed: null,
  maintenance: null,
  replacement: null,
  signals: { lastRelease: null, stale: false, incompatible: false },
  versions: [],
};
const market: Marketplace = {
  fetchedAt: "2026-12-20T19:00:00.000Z",
  stale: false,
  extensions: [
    basic,
    {
      ...basic,
      key: "other",
      id: "neithly-com/other",
      name: "Other",
      description: "Something else.",
      descriptions: undefined,
    },
  ],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getListExtensionsMockHandler({ extensions: [django, plain], unread: 0 }),
  http.get("*/marketplace", () => HttpResponse.json(market)),
);

describe("the description of an extension, in the language of the console (#2410)", () => {
  it("is the translation on the card, in the search and on the page, else the written sentence", async () => {
    const screen = await renderApp("/extensions");
    const card = screen.getByRole("listitem").filter({ hasText: "Django" });
    await expect.element(card.getByText(FRENCH)).toBeVisible();
    await expect.element(card.getByText(django.description!)).not.toBeInTheDocument();
    const other = screen.getByRole("listitem").filter({ hasText: "Flask" });
    await expect.element(other.getByText(plain.description!)).toBeVisible();

    await screen.getByRole("searchbox").fill("avec Django");
    await expect.element(screen.getByRole("link", { name: "Django" })).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Flask" })).not.toBeInTheDocument();

    await screen.getByRole("link", { name: "Django" }).click();
    await expect.element(screen.getByText(FRENCH)).toBeVisible();
  });

  it("is the translation on the card of the marketplace and in its search", async () => {
    const screen = await renderApp("/extensions?view=discover");
    const card = screen.getByRole("listitem").filter({ hasText: "Basic Auth" });
    await expect.element(card.getByText("Connexion par e-mail.")).toBeVisible();
    await screen
      .getByRole("searchbox", { name: "Chercher dans la marketplace" })
      .fill("par e-mail");
    await expect.element(screen.getByRole("link", { name: "Basic Auth" })).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Other" })).not.toBeInTheDocument();
  });

  it("is the translation in the import from a repository", async () => {
    worker.use(
      http.get("*/extensions/sources", () =>
        HttpResponse.json({
          repository: "someone/extensions",
          defaultBranch: "main",
          tags: ["v1.0.0"],
          ref: "v1.0.0",
          commit: "b".repeat(40),
          extensions: [
            {
              folder: "django",
              id: "django",
              name: "Django",
              version: "1.0.0",
              description: django.description,
              descriptions: { fr: FRENCH },
              tools: [],
              problem: null,
              installed: null,
              compatible: null,
            },
          ],
        }),
      ),
    );
    const screen = await renderApp("/extensions");
    await screen.getByRole("button", { name: "Importer une extension" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog
      .getByRole("textbox", { name: "Dépôt" })
      .fill("https://github.com/someone/extensions");
    await dialog.getByRole("button", { name: "Lire" }).click();
    await expect.element(dialog.getByText(FRENCH, { exact: false })).toBeVisible();
    await expect
      .element(dialog.getByText(django.description!, { exact: false }))
      .not.toBeInTheDocument();
  });
});
