import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Project } from "#src/api/generated/api.schemas";
import { getPreferences, setPreferences } from "#src/lib/preferences";
import { engine, project, RUN, run, runs, workflows } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const DEV = "0198f0b2-0000-7000-8000-0000000000e1";

/** Boutique with Dev, the environment the tool deploys, between Local and Production. */
const boutique: Project = {
  ...project,
  environments: [
    project.environments[0]!,
    {
      ...project.environments[0]!,
      id: DEV,
      slug: "dev",
      name: "Dev",
      deployedByTool: true,
      deployments: [],
    },
    project.environments[1]!,
  ],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [boutique] }),
  // What the pages of an environment read: its workflows, its engine, its runs.
  http.get("*/projects/:projectId/environments/:environmentId/workflows", () =>
    HttpResponse.json(workflows),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/engine", () =>
    HttpResponse.json(engine),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/runs", () => HttpResponse.json(runs)),
  http.get("*/projects/:projectId/environments/:environmentId/runs/:runId", () =>
    HttpResponse.json(run),
  ),
);

const sidebarOf = (screen: Awaited<ReturnType<typeof renderApp>>) =>
  screen.getByRole("navigation", { name: "Navigation" });

describe("the console in the sidebar", () => {
  it("keeps each page of an environment on one line, whatever its full name (#2405)", async () => {
    const screen = await renderApp("/projects/boutique/environments/local/runs");
    const link = sidebarOf(screen).getByRole("link", { name: "Réglages de l'environnement" });
    await expect.element(link).toBeVisible();
    // Said in full to a screen reader, drawn short: a longer label wrapped and was cut by the
    // scroll of the menu at 1366 x 768.
    expect(link.element().textContent).toBe("Réglages");
    const [row, other] = [link, sidebarOf(screen).getByRole("link", { name: "Événements" })].map(
      (item) => item.element().getBoundingClientRect().height,
    );
    expect(row).toBe(other);
  });

  it("puts the pages of an environment under « Console », its picker first", async () => {
    const screen = await renderApp("/projects/boutique/environments/local/runs");
    const sidebar = sidebarOf(screen);

    await expect.element(sidebar.getByText("Console", { exact: true })).toBeVisible();
    await expect
      .element(sidebar.getByRole("button", { name: "Local, environnement de la console" }))
      .toBeVisible();
    await expect
      .element(sidebar.getByRole("link", { name: "Événements" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/events");
    await expect
      .element(sidebar.getByRole("link", { name: "Réglages de l'environnement" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/settings");
    // How it is doing, then in the order of a chain: what runs, what links them, what they keep,
    // how it is set.
    const names = [...sidebar.element().querySelectorAll("a")].map(
      (link) => link.getAttribute("aria-label") ?? link.textContent,
    );
    const from = names.indexOf("Tableau de bord");
    expect(names.slice(from, from + 8)).toEqual([
      "Tableau de bord",
      "Monitoring",
      "Flux",
      "Workflows",
      "Runs",
      "Événements",
      "Base de données",
      "Réglages de l'environnement",
    ]);
  });

  it("opens a project on Dev when none of its environments was visited", async () => {
    const screen = await renderApp("/projects/boutique");
    const sidebar = sidebarOf(screen);

    await expect
      .element(sidebar.getByRole("button", { name: "Dev, environnement de la console" }))
      .toBeVisible();
    await expect
      .element(sidebar.getByRole("link", { name: "Tableau de bord" }))
      .toHaveAttribute("href", "/projects/boutique/environments/dev");
  });

  it("falls back on the first environment of a project without Dev", async () => {
    worker.use(getListProjectsMockHandler({ projects: [project] }));
    const screen = await renderApp("/projects/boutique");

    await expect
      .element(
        sidebarOf(screen).getByRole("button", { name: "Local, environnement de la console" }),
      )
      .toBeVisible();
  });

  // The editor has no environment: the sidebar of a page without a project kept the project of the
  // last environment opened (test of 2026-12-16).
  it("remembers the project whose pages are open, without an environment", async () => {
    setPreferences({ lastPlace: { project: "autre", environment: "production" } });
    await renderApp("/projects/boutique/settings", { keepPreferences: true });
    await expect
      .poll(() => getPreferences().lastPlace)
      .toEqual({ project: "boutique", environment: expect.any(String) });
  });

  it("keeps the environment visited last on the pages of the project", async () => {
    const screen = await renderApp("/projects/boutique/environments/production");
    const sidebar = sidebarOf(screen);
    await expect
      .element(sidebar.getByRole("button", { name: "Production, environnement de la console" }))
      .toBeVisible();
    await expect.poll(() => getPreferences().lastPlace?.environment).toBe("production");

    await sidebar.getByRole("link", { name: "Vue du projet" }).click();

    await expect.element(screen.getByRole("heading", { name: "Boutique", level: 1 })).toBeVisible();
    await expect
      .element(sidebar.getByRole("button", { name: "Production, environnement de la console" }))
      .toBeVisible();
  });

  it("is about no project on New project, nor on the extensions unless their link names one", async () => {
    const screen = await renderApp("/projects/boutique");
    const sidebar = sidebarOf(screen);
    await expect.element(sidebar.getByRole("link", { name: "Vue du projet" })).toBeVisible();

    await screen.router.navigate({ to: "/projects/new" });
    await expect.element(sidebar.getByRole("button", { name: "Choisir un projet" })).toBeVisible();
    expect(sidebar.getByRole("link", { name: "Vue du projet" }).query()).toBeNull();

    await screen.router.navigate({ to: "/extensions" });
    await expect.element(sidebar.getByRole("button", { name: "Choisir un projet" })).toBeVisible();
    expect(sidebar.getByRole("link", { name: "Vue du projet" }).query()).toBeNull();

    await screen.router.navigate({ to: "/extensions", search: { project: "boutique" } });
    await expect.element(sidebar.getByRole("link", { name: "Vue du projet" })).toBeVisible();
  });

  it("leaves the project on the list of the projects, and finds its environment again from there", async () => {
    const screen = await renderApp("/projects/boutique/environments/production");
    const sidebar = sidebarOf(screen);
    await expect.element(sidebar.getByRole("button", { name: /^Boutique/ })).toBeVisible();

    await sidebar.getByRole("button", { name: /^Boutique/ }).click();
    await screen.getByRole("menuitem", { name: "Tous les projets" }).click();

    await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();
    await expect.element(sidebar.getByRole("button", { name: "Choisir un projet" })).toBeVisible();
    expect(sidebar.getByRole("link", { name: "Vue du projet" }).query()).toBeNull();
    expect(
      sidebar.getByRole("button", { name: "Production, environnement de la console" }).query(),
    ).toBeNull();

    await sidebar.getByRole("button", { name: "Choisir un projet" }).click();
    await screen.getByRole("menuitem", { name: "Boutique" }).click();
    await expect
      .element(sidebar.getByRole("button", { name: "Production, environnement de la console" }))
      .toBeVisible();
  });

  // A visit to Production turned the test mode of the editor to it, which has none (first pass
  // of the staging test of 2026-12-13): the environment tested last is kept apart.
  it("keeps apart the environment with a test mode visited last, which Production is not", async () => {
    const screen = await renderApp("/projects/boutique/environments/dev");
    await expect
      .poll(() => getPreferences().lastTested)
      .toEqual({
        project: "boutique",
        environment: "dev",
      });

    await screen.router.navigate({
      to: "/projects/$project/environments/$environment",
      params: { project: "boutique", environment: "production" },
    });
    await expect.poll(() => getPreferences().lastPlace?.environment).toBe("production");
    expect(getPreferences().lastTested).toEqual({ project: "boutique", environment: "dev" });
  });

  it("goes to the same page in the environment picked, to its dashboard from a project page", async () => {
    const screen = await renderApp("/projects/boutique/environments/local/runs");
    const sidebar = sidebarOf(screen);

    await sidebar.getByRole("button", { name: "Local, environnement de la console" }).click();
    const menu = screen.getByRole("menu");
    await expect.element(menu.getByRole("menuitem", { name: /Local/ })).toMatchTextContent(/Local/);
    await expect
      .element(
        menu.getByRole("menuitem", { name: /Local/ }).getByLabelText("Environnement courant"),
      )
      .toBeVisible();
    await menu.getByRole("menuitem", { name: "Production" }).click();

    await expect
      .poll(() => screen.router.state.location.pathname)
      .toBe("/projects/boutique/environments/production/runs");

    await sidebar.getByRole("link", { name: "Vue du projet" }).click();
    await expect.element(screen.getByRole("heading", { name: "Boutique", level: 1 })).toBeVisible();
    await sidebar.getByRole("button", { name: "Production, environnement de la console" }).click();
    await screen.getByRole("menu").getByRole("menuitem", { name: "Dev" }).click();

    await expect
      .poll(() => screen.router.state.location.pathname)
      .toBe("/projects/boutique/environments/dev");
  });

  it("goes from a run to the runs of the environment picked: a run is in one environment only", async () => {
    const screen = await renderApp(`/projects/boutique/environments/local/runs/${RUN}`);
    const sidebar = sidebarOf(screen);

    await sidebar.getByRole("button", { name: "Local, environnement de la console" }).click();
    await screen.getByRole("menu").getByRole("menuitem", { name: "Production" }).click();

    await expect
      .poll(() => screen.router.state.location.pathname)
      .toBe("/projects/boutique/environments/production/runs");
  });

  it("offers « Nouvelle application » under the applications once the project has a repository (#480)", async () => {
    worker.use(
      http.get("*/projects/:projectId/applications", () =>
        HttpResponse.json({
          branch: "dev",
          devBranch: "dev",
          problem: null,
          changed: false,
          applications: [],
          kinds: {},
          unrecognised: [],
        }),
      ),
    );
    const screen = await renderApp("/projects/boutique/environments/local/runs");

    await sidebarOf(screen).getByRole("button", { name: "Nouvelle application" }).click();

    await expect
      .element(screen.getByRole("dialog", { name: "Nouvelle application" }))
      .toBeVisible();
  });

  it("offers no « Nouvelle application » while the project has no repository: its applications come with it (#480)", async () => {
    const screen = await renderApp("/projects/boutique/environments/local/runs");

    await expect.element(sidebarOf(screen).getByText("Console", { exact: true })).toBeVisible();
    await expect
      .element(sidebarOf(screen).getByRole("button", { name: "Nouvelle application" }))
      .not.toBeInTheDocument();
  });
});

describe("the project menu of the sidebar (NAV-1)", () => {
  /** Seven projects, named p1 to p7, each with Local and Dev. */
  const many = Array.from({ length: 7 }, (_, index) => ({
    ...boutique,
    id: `0198f0b2-0000-7000-8000-00000000b00${index}`,
    slug: `p${index + 1}`,
    name: `Projet ${index + 1}`,
  }));

  it("lists the five projects opened last, the latest first, each on the environment last used", async () => {
    worker.use(getListProjectsMockHandler({ projects: many }));
    const opened = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString();
    setPreferences({
      opened: { [many[2]!.id]: opened(20), [many[5]!.id]: opened(19), [many[0]!.id]: opened(18) },
      lastEnvironments: { p3: "dev", p6: "local", p1: "disparu" },
    });
    const screen = await renderApp("/projects/p1", { keepPreferences: true });
    await sidebarOf(screen).getByRole("button", { name: "Projet 1" }).click();

    const items = screen.getByRole("menuitem");
    await expect.poll(() => items.elements().length).toBeGreaterThanOrEqual(5);
    const listed = items
      .elements()
      .filter((item) => item.querySelector("span[title^='Projet']"))
      .map((item) => [
        item.querySelector("span[title]")?.getAttribute("title"),
        item.getAttribute("href"),
      ]);
    expect(listed.slice(0, 3)).toEqual([
      // The page itself, opened just now, whose kept environment is gone: its own page.
      ["Projet 1", "/projects/p1"],
      ["Projet 3", "/projects/p3/environments/dev"],
      ["Projet 6", "/projects/p6/environments/local"],
    ]);
    // Never more than five, whatever the list.
    expect(listed).toHaveLength(5);
  });

  it("files the projects of a group under its name, those of none first (PRJ-3)", async () => {
    const grouped = many.map((project, index) => ({
      ...project,
      group: index === 2 || index === 5 ? "Clients" : null,
    }));
    worker.use(getListProjectsMockHandler({ projects: grouped }));
    const opened = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString();
    setPreferences({ opened: { [grouped[2]!.id]: opened(20), [grouped[5]!.id]: opened(19) } });
    const screen = await renderApp("/projects/p1", { keepPreferences: true });
    await sidebarOf(screen).getByRole("button", { name: "Projet 1" }).click();

    const menu = screen.getByRole("menu");
    await expect.element(menu.getByText("Clients", { exact: true })).toBeVisible();
    const text = (menu.element() as HTMLElement).innerText;
    // Those on their own come before the heading, the group's projects after it.
    expect(text.indexOf("Projet 1")).toBeLessThan(text.indexOf("Clients"));
    expect(text.indexOf("Clients")).toBeLessThan(text.indexOf("Projet 3"));
    expect(text.indexOf("Projet 3")).toBeLessThan(text.indexOf("Projet 6"));
  });

  it("remembers the environment of a project when its pages are visited", async () => {
    await renderApp("/projects/boutique/environments/production");
    await expect.poll(() => getPreferences().lastEnvironments).toEqual({ boutique: "production" });
  });
});
