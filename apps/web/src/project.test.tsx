import "./styles.css";
import { focusManager } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import { getListProjectsQueryKey } from "#src/api/generated/api";
import {
  getGetRepositoryMockHandler,
  getListProjectsMockHandler,
  getReadApplicationsMockHandler,
  getReadEnvironmentHealthMockHandler,
} from "#src/api/generated/api.msw";
import type { EnvironmentHealth, Project } from "#src/api/generated/api.schemas";
import { health, LOCAL, linkedRepository, MAIN_API, onTheTool, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const SITE = "0198f0b2-0000-7000-8000-0000000000d1";

/** Boutique, its API in Local and Production, its site in Local only. */
const boutique: Project = {
  ...project,
  applications: [
    ...project.applications,
    {
      id: SITE,
      slug: "site",
      name: "Site",
      type: "web",
      group: null,
      missingSince: null,
      upcoming: false,
    },
  ],
  environments: project.environments.map((environment) =>
    environment.id === LOCAL
      ? {
          ...environment,
          deployments: [
            ...environment.deployments,
            { applicationId: SITE, url: "http://localhost:5173", connected: true, keySetAt: null },
          ],
        }
      : environment,
  ),
};

/** Local answers, its site too; Production refuses the key of its API. */
const healthOf = (environmentId: string): EnvironmentHealth =>
  environmentId === LOCAL
    ? {
        ...health,
        applications: [
          ...health.applications,
          {
            applicationId: SITE,
            state: "up",
            self: null,
            revision: null,
            http: { status: 200 },
            figures: null,
          },
        ],
      }
    : {
        ...health,
        applications: [
          {
            applicationId: MAIN_API,
            state: "refused",
            message: "The admin API refuses this key (HTTP 401)",
            self: null,
            revision: null,
            http: null,
            figures: null,
          },
        ],
        environment: { state: "unread", message: "No API answers" },
      };

const worker = mockApi(
  getListProjectsMockHandler({ projects: [boutique] }),
  getReadEnvironmentHealthMockHandler(({ params }) => healthOf(params.environmentId as string)),
);

const page = `/projects/boutique`;

/** The cell of an application in an environment, in the table of the page. */
const cellOf = (screen: Awaited<ReturnType<typeof renderApp>>, row: number, column: number) =>
  screen
    .getByRole("main")
    .getByRole("table")
    .first()
    .getByRole("row")
    .nth(row)
    .getByRole("cell")
    .nth(column);

describe("the view of a project", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("says what it holds, then each application in each environment: its state, its address, what it did", async () => {
    const screen = await renderApp(page);
    const main = screen.getByRole("main");

    await expect.element(main.getByRole("heading", { name: "Boutique", level: 1 })).toBeVisible();
    await expect
      .element(
        main.getByText("2 applications · 2 environnements · une base de données par environnement"),
      )
      .toBeVisible();
    const api = cellOf(screen, 1, 0);
    await expect.element(api.getByRole("link", { name: /^Répond :/ })).toBeVisible();
    await expect.element(api.getByText("http://localhost:3000")).toBeVisible();
    await expect.element(api.getByText(/^2 échecs en 24 h, dernier/)).toBeVisible();
    await expect.element(cellOf(screen, 2, 0).getByText("HTTP 200")).toBeVisible();
  });

  it("gives no address for an application of Dev, and those of the other environments (ADR 0020)", async () => {
    worker.use(getListProjectsMockHandler({ projects: [onTheTool(boutique)] }));
    const screen = await renderApp(page);

    await expect
      .element(cellOf(screen, 1, 0).getByRole("link", { name: /^Répond :/ }))
      .toBeVisible();
    await expect.element(screen.getByText(/127\.0\.0\.1/)).not.toBeInTheDocument();
    await expect
      .element(cellOf(screen, 1, 1).getByText("https://api.boutique.example"))
      .toBeVisible();
  });

  // With no API, the web apps say how an environment does: never « checking » for ever.
  it.each([
    ["answers", { state: "up" as const, http: { status: 200 } }, /Production : Joignable/],
    ["does not answer", { state: "unreachable" as const, http: null }, /Production : Hors ligne/],
  ])("says on the list how web apps alone do when one %s", async (_, site, name) => {
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/health", () =>
        HttpResponse.json({
          ...health,
          applications: [
            { applicationId: SITE, self: null, revision: null, figures: null, ...site },
          ],
          environment: { state: "none" },
        }),
      ),
    );
    const screen = await renderApp("/");

    await expect.element(screen.getByRole("link", { name })).toBeVisible();
  });

  it("keeps its title on a line of 30 px, its mark inside", async () => {
    const screen = await renderApp(page);
    const title = screen.getByRole("heading", { name: "Boutique", level: 1 });
    await expect.element(title).toBeVisible();
    expect(title.element().getBoundingClientRect().height).toBeCloseTo(30, 0);
  });

  it("tells a refused key, and leads to where it is replaced", async () => {
    const screen = await renderApp(page);
    const cell = cellOf(screen, 1, 1);

    await expect.element(cell.getByRole("link", { name: /^Illisible / })).toBeVisible();
    await expect
      .element(
        cell.getByRole("link", { name: "Remplacer la clé d'API principale dans Production" }),
      )
      .toHaveAttribute("href", "/projects/boutique/environments/production/settings#api");
  });

  it("tells an application an environment does not deploy, and leads to where it is added", async () => {
    const screen = await renderApp(page);
    const cell = cellOf(screen, 2, 1);

    await expect.element(cell.getByText("Sans application", { exact: true })).toBeVisible();
    await expect
      .element(cell.getByRole("link", { name: "Ajouter l'adresse de Site dans Production" }))
      .toHaveAttribute("href", "/projects/boutique/environments/production/settings#site");
  });

  // The tool gives the addresses of Dev: there is none to add (test of 2026-12-16, N3).
  it("says why an application has no address in Dev, and offers to add none (N3)", async () => {
    const [local, production] = boutique.environments;
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...boutique,
            environments: [
              { ...local!, name: "Dev", slug: "dev", deployedByTool: true, deployments: [] },
              production!,
            ],
          },
        ],
      }),
    );
    const why = "Elle y tourne une fois son code déployé depuis la branche de Dev.";
    const screen = await renderApp(page);

    await expect.element(cellOf(screen, 1, 0).getByText(why)).toBeVisible();
    await expect
      .element(cellOf(screen, 2, 0).getByText("L'outil ne déploie pas encore les sites."))
      .toBeVisible();
    expect(cellOf(screen, 1, 0).getByRole("link").elements()).toEqual([]);

    const itsPage = await renderApp("/projects/boutique/environments/dev/apps/api");
    await expect.element(itsPage.getByRole("main").last().getByText(why)).toBeVisible();
  });

  // VP-2: the branch an environment follows, a lock when protected, no PRODUCTION tag, and for an
  // API the commit it runs, linked to its page at the host; its type, framework and folder.
  it("shows the branch of each environment, its lock, the commit an API runs and where it lives", async () => {
    const withBranches: Project = {
      ...boutique,
      environments: boutique.environments.map((environment) =>
        environment.id === LOCAL
          ? { ...environment, branch: "dev" }
          : { ...environment, branch: "main", protected: true },
      ),
    };
    const commit = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
    const asked: string[] = [];
    worker.use(
      getListProjectsMockHandler({ projects: [withBranches] }),
      getGetRepositoryMockHandler(linkedRepository),
      http.get("*/projects/:projectId/repository/commit-dates", ({ request }) => {
        asked.push(...(new URL(request.url).searchParams.get("shas") ?? "").split(","));
        return HttpResponse.json({
          dates: { [commit]: new Date(Date.now() - 3_600_000).toISOString() },
        });
      }),
      getReadEnvironmentHealthMockHandler(({ params }) => {
        const base = healthOf(params.environmentId as string);
        return {
          ...base,
          applications: base.applications.map((application) =>
            application.applicationId === MAIN_API && application.state === "up"
              ? { ...application, commit }
              : application,
          ),
        };
      }),
    );
    const screen = await renderApp(page);
    const main = screen.getByRole("main");
    const local = main.getByRole("columnheader").nth(1);
    const production = main.getByRole("columnheader").nth(2);

    await expect.element(local.getByText("dev", { exact: true })).toBeVisible();
    await expect.element(production.getByText("main", { exact: true })).toBeVisible();
    await expect
      .element(production.getByRole("img", { name: "Environnement protégé" }))
      .toBeVisible();
    expect(local.getByRole("img", { name: "Environnement protégé" }).elements()).toEqual([]);
    expect(main.getByText("PRODUCTION", { exact: true }).elements()).toEqual([]);

    // Its folder and its type, as the repository has them.
    const first = main.getByRole("table").first().getByRole("row").nth(1).getByRole("rowheader");
    await expect.element(first.getByText("apps/api")).toBeVisible();
    // The gear opens its settings, on its own page (VP-4).
    await expect
      .element(first.getByRole("link", { name: "Réglages de API principale" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/apps/api?tab=settings");

    const link = cellOf(screen, 1, 0).getByRole("link", { name: "1a2b3c4" });
    await expect
      .element(link)
      .toHaveAttribute("href", `https://github.com/equipe/boutique/commit/${commit}`);
    // When it was made, on the same line: the last update of what Local runs (VP-1).
    await expect
      .element(cellOf(screen, 1, 0).getByText(/^Commit 1a2b3c4 · mis à jour /))
      .toBeVisible();
    expect(asked).toEqual([commit]);
  });

  it("heads each environment with how it does, its failures, its dashboard and its settings", async () => {
    const screen = await renderApp(page);
    const main = screen.getByRole("main");
    const head = main.getByRole("columnheader").nth(2);

    // The state is a badge beside the name; its whole sentence is read with it.
    await expect.element(head.getByText("Illisible", { exact: true })).toBeVisible();
    await expect.element(main.getByRole("columnheader").nth(1).getByText("Répond")).toBeVisible();
    await expect
      .element(head.getByRole("link", { name: "Production", exact: true }))
      .toHaveAttribute("href", "/projects/boutique/environments/production");
    await main.getByRole("link", { name: "Réglages de Production" }).click();

    await expect
      .poll(() => screen.router.state.location.pathname)
      .toBe("/projects/boutique/environments/production/settings");
  });

  it("says an environment it could not check, not that none of its applications answers", async () => {
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/health", ({ params }) =>
        params.environmentId === LOCAL
          ? HttpResponse.json(healthOf(LOCAL))
          : HttpResponse.json({ statusCode: 500, message: "down" }, { status: 500 }),
      ),
    );
    const screen = await renderApp(page);
    const head = screen.getByRole("main").getByRole("columnheader").nth(2);

    await expect.element(head.getByText("Non vérifié")).toBeVisible();
    expect(head.getByText(/Aucune application ne répond/).elements()).toEqual([]);
  });

  it("says an application to come, in the sidebar", async () => {
    const billing = {
      id: "0198f0b2-0000-7000-8000-0000000000d1",
      slug: "billing",
      name: "Facturation",
      type: "api" as const,
      group: null,
      missingSince: "2026-12-08T10:00:00.000Z",
      upcoming: true,
    };
    const applications = [...boutique.applications, billing];
    worker.use(
      getListProjectsMockHandler({ projects: [{ ...boutique, applications }] }),
      getReadApplicationsMockHandler({
        branch: "main",
        devBranch: null,
        problem: null,
        changed: false,
        applications,
        kinds: {},
        unrecognised: [],
      }),
    );
    const local = await renderApp("/projects/boutique/environments/local");
    const link = local
      .getByRole("list", { name: "Applications dans Local" })
      .getByRole("link", { name: /^Facturation/ });
    await expect
      .element(link)
      .toHaveAttribute("title", "Facturation · À venir : son code attend un commit ou une fusion");
    await expect.element(link.getByText("À venir", { exact: true })).toBeVisible();
  });

  // Removed, its folder deleted and committed, it stayed greyed out in the menu (#460).
  it("leaves out of the sidebar an application whose folder is gone", async () => {
    const applications = boutique.applications.map((application) =>
      application.id === SITE
        ? { ...application, missingSince: "2026-12-07T10:00:00.000Z" }
        : application,
    );
    worker.use(
      getListProjectsMockHandler({ projects: [{ ...boutique, applications }] }),
      getReadApplicationsMockHandler({
        branch: "main",
        devBranch: null,
        problem: null,
        changed: false,
        applications,
        kinds: {},
        unrecognised: [],
      }),
    );
    const screen = await renderApp("/projects/boutique/environments/local");
    const menu = screen.getByRole("list", { name: "Applications dans Local" });
    await expect.element(menu.getByRole("link", { name: /^API principale/ })).toBeVisible();
    expect(menu.getByRole("link", { name: /^Site/ }).elements()).toEqual([]);
  });

  it("files the applications of a group under its name, in the view and in the sidebar", async () => {
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...boutique,
            applications: boutique.applications.map((application) =>
              application.id === SITE ? { ...application, group: "Vitrine" } : application,
            ),
          },
        ],
      }),
    );
    const screen = await renderApp(page);
    const matrix = screen.getByRole("region", { name: "Applications et environnements" });

    await expect.element(matrix.getByText("Vitrine", { exact: true }).first()).toBeVisible();

    const local = await renderApp("/projects/boutique/environments/local");
    await expect
      .element(
        local
          .getByRole("list", { name: "Vitrine dans Local" })
          .getByRole("link", { name: /^Site/ }),
      )
      .toBeVisible();
    await expect
      .element(
        local
          .getByRole("list", { name: "Applications dans Local" })
          .getByRole("link", { name: /^API principale/ }),
      )
      .toBeVisible();
  });

  it("scrolls the table sideways past a few environments, the applications kept at the left", async () => {
    const more = Array.from({ length: 8 }, (_, index) => ({
      ...boutique.environments[1]!,
      id: `0198f0b2-0000-7000-8000-0000000001${String(index).padStart(2, "0")}`,
      slug: `staging-${index + 1}`,
      name: `Staging ${index + 1}`,
    }));
    worker.use(
      getListProjectsMockHandler({
        projects: [{ ...boutique, environments: [...boutique.environments, ...more] }],
      }),
    );
    const screen = await renderApp(page);
    const table = screen
      .getByRole("region", { name: "Applications et environnements" })
      .getByRole("table");
    await expect.element(table.getByRole("columnheader", { name: /Staging 8/ })).toBeVisible();
    const scroller = table.element().parentElement!;

    // Each environment keeps a column of 16 rem: the table scrolls rather than squeezing them.
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    for (const header of table.getByRole("columnheader").elements().slice(1)) {
      expect(header.getBoundingClientRect().width).toBeGreaterThanOrEqual(16 * rem);
    }
    const application = table.getByRole("rowheader", { name: /^API principale/ }).element();
    const left = application.getBoundingClientRect().left;
    scroller.scrollLeft = 600;
    await expect.poll(() => scroller.scrollLeft).toBe(600);
    expect(application.getBoundingClientRect().left).toBe(left);
  });

  it("brings the next environment with an arrow, gone once the last one shows", async () => {
    const more = Array.from({ length: 2 }, (_, index) => ({
      ...boutique.environments[1]!,
      id: `0198f0b2-0000-7000-8000-00000000010${index}`,
      slug: `staging-${index + 1}`,
      name: `Staging ${index + 1}`,
    }));
    worker.use(
      getListProjectsMockHandler({
        projects: [{ ...boutique, environments: [...boutique.environments, ...more] }],
      }),
    );
    const screen = await renderApp(page);
    const region = screen.getByRole("region", { name: "Applications et environnements" });
    const arrow = region.getByRole("button", { name: "Voir l’environnement suivant" });
    await expect.element(arrow).toBeVisible();
    const scroller = region.getByRole("table").element().parentElement!;

    // On top of the cells it covers. Clicked in the page: the runner aims a few pixels off a
    // target this small at the right edge of its scaled frame.
    const button = arrow.element() as HTMLButtonElement;
    const box = button.getBoundingClientRect();
    expect(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)).toBe(button);
    button.click();
    await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0);
    scroller.scrollLeft = scroller.scrollWidth;
    await expect.element(arrow).not.toBeInTheDocument();
    scroller.scrollLeft = 0;
    await expect.element(arrow).toBeVisible();
  });

  it("shows no arrow when every environment fits", async () => {
    const screen = await renderApp(page);
    const region = screen.getByRole("region", { name: "Applications et environnements" });

    await expect.element(region.getByRole("table")).toBeVisible();
    expect(region.getByRole("button", { name: "Voir l’environnement suivant" }).elements()).toEqual(
      [],
    );
  });

  it("draws the bottom of the table once, by its frame", async () => {
    const screen = await renderApp(page);
    const table = screen
      .getByRole("region", { name: "Applications et environnements" })
      .getByRole("table");
    await expect.element(table.getByRole("rowheader", { name: /^Site/ })).toBeVisible();
    const frame = getComputedStyle(table.element().parentElement!);
    expect(frame.borderBottomWidth).toBe("1px");

    const last = table.getByRole("row").last();
    for (const cell of [
      ...last.getByRole("rowheader").elements(),
      ...last.getByRole("cell").elements(),
    ]) {
      expect(getComputedStyle(cell).borderBottomWidth).toBe("0px");
    }
  });

  it("shows a card per application on a phone, a line per environment", async () => {
    await browser.viewport(390, 844);
    onTestFinished(() => browser.viewport(1280, 800));
    const screen = await renderApp(page);
    const main = screen.getByRole("main");

    await expect
      .element(
        main
          .getByRole("listitem")
          .filter({ hasText: /^API principale/ })
          .first(),
      )
      .toBeVisible();
    // The table of the matrix, the first of the page, is not drawn.
    expect(main.element().querySelector("table")?.checkVisibility()).toBe(false);
  });

  it("offers no new environment: the project came with its four", async () => {
    const screen = await renderApp(page);

    const main = screen.getByRole("main");
    await expect.element(main.getByRole("heading", { name: "Boutique", level: 1 })).toBeVisible();
    expect(main.getByRole("link", { name: "Nouvel environnement" }).elements()).toEqual([]);
    // The settings are one click away in the sidebar, not a button of this page (VP-1).
    expect(main.getByRole("link", { name: "Réglages du projet" }).elements()).toEqual([]);
    expect(main.getByRole("region", { name: "Applications du dépôt" }).elements()).toEqual([]);
  });

  it("shows the banner of the project, a colour or an image, and no button to change it (R40)", async () => {
    let shown: Project = { ...project, banner: "blue" };
    worker.use(getListProjectsMockHandler(() => ({ projects: [shown] })));
    const screen = await renderApp(page);
    const main = screen.getByRole("main");
    await expect.element(main.getByRole("img", { name: "Bannière du projet, Bleu" })).toBeVisible();
    // Set from the settings of the project, not from here.
    expect(main.getByRole("button", { name: /bannière/i }).elements()).toEqual([]);

    shown = { ...project, banner: null, bannerImageAt: "2026-12-21T10:00:00.000Z" };
    await screen.queryClient.invalidateQueries();
    await expect
      .element(main.getByRole("img", { name: "Image de bannière du projet" }))
      .toBeVisible();
  });

  it("keeps the page when the projects fail to load again, and says so", async () => {
    let down = false;
    worker.use(
      http.get("*/projects", () =>
        down
          ? HttpResponse.json({ statusCode: 500, message: "down" }, { status: 500 })
          : HttpResponse.json({ projects: [boutique] }),
      ),
    );
    const screen = await renderApp(page);
    const main = screen.getByRole("main");
    await expect
      .element(cellOf(screen, 1, 0).getByRole("link", { name: /^Répond :/ }))
      .toBeVisible();

    down = true;
    // Back to the tab: what is shown is read again.
    focusManager.setFocused(true);

    await expect
      .poll(() => screen.queryClient.getQueryState(getListProjectsQueryKey())?.status)
      .toBe("error");
    await expect
      .element(cellOf(screen, 1, 0).getByRole("link", { name: /^Répond :/ }))
      .toBeVisible();
    // The re-read that failed is said, for a reason of the tool, not of an environment.
    const notice = main.getByText(/Le projet n'a pas pu être relu/);
    await expect.element(notice).toBeVisible();
    expect(notice.element().closest('[role="status"]')?.textContent).toBe(
      "Le projet n'a pas pu être relu : il est montré tel qu'il était. Le serveur de l'outil a renvoyé une erreur, ou n'a pas répondu.",
    );
  });

  it("says a project that does not exist", async () => {
    const screen = await renderApp(`/projects/${LOCAL}`);

    await expect.element(screen.getByRole("heading", { name: "Projet introuvable" })).toBeVisible();
  });
});
