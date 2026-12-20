// The version of the tool (ADR 0040): its section of the settings, and the way to it in the
// sidebar while a newer one is out. Nothing is said offline, with the check off, or from the source.
import "./styles.css";
import type { ToolVersion } from "@repo/schemas";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const RUNNING = "a".repeat(40);

const release: ToolVersion = {
  version: "v2026.12.20",
  commit: RUNNING,
  channel: "main",
  image: "ghcr.io/neithly-com/nocode-platform:latest",
  check: "available",
  checkedAt: "2026-12-21T09:00:00.000Z",
  latest: {
    version: "v2026.12.21",
    url: "https://github.com/neithly-com/nocode-platform/releases/tag/v2026.12.21",
    publishedAt: "2026-12-21T08:00:00.000Z",
    notes: "### Features\n\n- **web**: a panel for updates (#666)",
    commits: [],
    ahead: null,
  },
};

const serve = (version: ToolVersion) =>
  worker.use(http.get("*/tool/version", () => HttpResponse.json(version)));

describe("the version of the tool", () => {
  it("tells the newer release, what it brings and how to install it", async () => {
    serve(release);
    const screen = await renderApp("/settings");
    const section = screen;
    await expect.element(section.getByText("v2026.12.21")).toBeVisible();
    await expect.element(section.getByText("v2026.12.20")).toBeVisible();
    await expect.element(section.getByText("Elle suit la branche main.")).toBeVisible();
    await expect.element(section.getByText(/a panel for updates/)).toBeVisible();
    await expect
      .element(section.getByText(/docker pull ghcr\.io\/neithly-com\/nocode-platform:latest/))
      .toBeVisible();
    await expect
      .element(section.getByRole("link", { name: "v2026.12.21", exact: true }))
      .toHaveAttribute("href", release.latest!.url);
    await expect
      .element(section.getByRole("link", { name: "guide d'installation" }))
      .toHaveAttribute("href", expect.stringContaining("/help/installation"));
  });

  it("lists the changes of a branch, with how many are not shown", async () => {
    serve({
      ...release,
      version: "aaaaaaa",
      channel: "staging",
      image: "ghcr.io/neithly-com/nocode-platform:staging",
      latest: {
        version: "bbbbbbb",
        url: "https://github.com/neithly-com/nocode-platform/compare/a...b",
        publishedAt: null,
        notes: null,
        commits: [
          { commit: "bbbbbbb", subject: "fix(api): the last one" },
          { commit: "ccccccc", subject: "feat(web): the one before" },
        ],
        ahead: 25,
      },
    });
    const screen = await renderApp("/settings");
    const section = screen;
    await expect.element(section.getByText("25 changements depuis cette version")).toBeVisible();
    await expect.element(section.getByText("fix(api): the last one")).toBeVisible();
    await expect.element(section.getByText("Et 23 de plus.")).toBeVisible();
    await expect
      .element(section.getByText(/docker pull ghcr\.io\/neithly-com\/nocode-platform:staging/))
      .toBeVisible();
  });

  it("points to it from the sidebar while a newer one is out, and not otherwise", async () => {
    serve(release);
    let screen = await renderApp("/");
    const link = screen.getByRole("link", { name: "Nouvelle version v2026.12.21 de l'outil" });
    await expect.element(link).toHaveAttribute("href", expect.stringContaining("/settings"));
    await screen.unmount();

    serve({ ...release, check: "current", latest: null });
    screen = await renderApp("/");
    await expect.element(screen.getByRole("link", { name: "Préférences" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Nouvelle version/ }).elements()).toHaveLength(0);
  });

  it.each([
    ["unreachable", /GitHub est injoignable/],
    ["off", /désactivée sur cette instance/],
    ["source", /Non vérifié/],
  ] as const)(
    "says nothing is known when the check is %s, and offers no update",
    async (check, said) => {
      serve({ ...release, check, latest: null, checkedAt: null });
      const screen = await renderApp("/settings");
      const section = screen;
      await expect.element(section.getByText(said)).toBeVisible();
      expect(section.getByText(/docker pull/).elements()).toHaveLength(0);
    },
  );

  it("keeps the page, and offers to try again, when the version cannot be read", async () => {
    worker.use(http.get("*/tool/version", () => HttpResponse.json({}, { status: 500 })));
    const screen = await renderApp("/settings");
    await expect
      .element(screen.getByText("La version de l'outil n'a pas pu être lue."))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
  });
});
