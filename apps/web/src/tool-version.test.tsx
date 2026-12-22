// The version of the tool (ADR 0040): its section of the settings, and the way to it in the
// sidebar while a newer one is out. Nothing is said offline, with the check off, or from the source.
import "./styles.css";
import type { ToolUpdate, ToolVersion } from "@repo/schemas";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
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
    // The guide is named twice: by the row of the update, and by the commands to run.
    await expect
      .element(section.getByRole("link", { name: "guide d'installation" }).last())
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
    await expect.element(screen.getByRole("button", { name: /Ada Lovelace/ })).toBeVisible();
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

// The update button (ADR 0046): there with an updater beside the tool, for an admin, where a newer
// version is out.
describe("the update button", () => {
  const idle: ToolUpdate = {
    enabled: true,
    reachable: true,
    state: "idle",
    step: null,
    outcome: null,
    reason: null,
    detail: null,
    backup: null,
    startedAt: null,
    finishedAt: null,
  };
  const serveUpdate = (update: ToolUpdate) =>
    worker.use(http.get("*/tool/update", () => HttpResponse.json(update)));

  it("offers nothing where no updater is set up, and says so, with the way to one", async () => {
    serve(release);
    serveUpdate({ ...idle, enabled: false, reachable: false, state: null });
    const screen = await renderApp("/settings");
    await expect.element(screen.getByText("v2026.12.21")).toBeVisible();
    await expect
      .element(screen.getByText(/aucun updater n'est installé à côté de l'outil/))
      .toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "guide d'installation" }).first())
      .toHaveAttribute("href", expect.stringContaining("/help/installation"));
    expect(screen.getByRole("button", { name: "Mettre à jour l'outil" }).elements()).toHaveLength(
      0,
    );
  });

  it("says a tool run from its sources has no button because it does not know its version", async () => {
    serve({ ...release, version: null, commit: null, image: null, check: "source", latest: null });
    serveUpdate({ ...idle, enabled: false, reachable: false, state: null });
    const screen = await renderApp("/settings");
    await expect.element(screen.getByText(/tourne depuis ses sources/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Mettre à jour l'outil" }).elements()).toHaveLength(
      0,
    );
  });

  it("says there is nothing to update to when no newer version is known", async () => {
    serve({ ...release, check: "current", latest: null });
    serveUpdate(idle);
    const screen = await renderApp("/settings");
    await expect
      .element(screen.getByText(/Aucune version plus récente n'est connue/))
      .toBeVisible();
  });

  it("asks to confirm, warns of the stop and the backup, then starts the update", async () => {
    serve(release);
    serveUpdate(idle);
    let asked = 0;
    worker.use(
      http.post("*/tool/update", () => {
        asked += 1;
        return HttpResponse.json(
          { ...idle, state: "running", step: "backing_up", startedAt: "2026-12-21T09:00:00.000Z" },
          { status: 202 },
        );
      }),
    );
    const screen = await renderApp("/settings");

    await screen.getByRole("button", { name: "Mettre à jour l'outil" }).click();
    await expect.element(screen.getByText(/trois dernières sauvegardes/)).toBeVisible();
    expect(asked).toBe(0);
    await screen.getByRole("button", { name: "Mettre à jour maintenant" }).click();

    await expect.element(screen.getByText("Sauvegarde des données…")).toBeVisible();
    expect(asked).toBe(1);
    expect(screen.getByRole("button", { name: "Mettre à jour l'outil" }).elements()).toHaveLength(
      0,
    );
  });

  it("does not start while the maker only cancels", async () => {
    serve(release);
    serveUpdate(idle);
    const screen = await renderApp("/settings");

    await screen.getByRole("button", { name: "Mettre à jour l'outil" }).click();
    await screen.getByRole("button", { name: "Annuler" }).click();

    await expect
      .element(screen.getByRole("button", { name: "Mettre à jour l'outil" }))
      .toBeVisible();
  });

  it("gives nothing to a developer, who is not an admin", async () => {
    serve(release);
    serveUpdate(idle);
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "developer" } }),
      ),
    );
    const screen = await renderApp("/settings");

    await expect.element(screen.getByText("Mettre à jour d'ici")).toBeVisible();
    await expect.element(screen.getByText(/Seul un administrateur peut mettre/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Mettre à jour l'outil" }).elements()).toHaveLength(
      0,
    );
  });

  it("says the previous version runs again, and where the backup is, when the new one failed", async () => {
    serve({ ...release, check: "current", latest: null });
    serveUpdate({
      ...idle,
      state: "finished",
      outcome: "rolled_back",
      reason: "unhealthy",
      detail: "The new version is not healthy",
      backup: "2026-12-20T11-30-00Z.tar",
      finishedAt: new Date().toISOString(),
    });
    const screen = await renderApp("/settings");

    await expect.element(screen.getByText(/précédente tourne donc de nouveau/)).toBeVisible();
    await expect.element(screen.getByText(/2026-12-20T11-30-00Z\.tar/)).toBeVisible();
    await expect.element(screen.getByText("The new version is not healthy")).toBeVisible();
  });

  it("keeps saying where a running update is for a developer, and when no newer version shows", async () => {
    serve({ ...release, check: "current", latest: null });
    serveUpdate({ ...idle, state: "running", step: "backing_up" });
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "developer" } }),
      ),
    );
    const screen = await renderApp("/settings");
    await expect.element(screen.getByText("Sauvegarde des données…")).toBeVisible();
  });

  it("says the updater does not answer", async () => {
    serve(release);
    serveUpdate({ ...idle, reachable: false, state: null });
    const screen = await renderApp("/settings");

    await expect.element(screen.getByText("L'updater ne répond pas.")).toBeVisible();
  });
});
