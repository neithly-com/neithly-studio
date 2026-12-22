import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  getListEnvironmentRunsMockHandler,
  getListEnvironmentWorkflowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentRunMockHandler,
} from "#src/api/generated/api.msw";
import { POLL_MS } from "#src/lib/polling";
import { engine, healthFrom, project, RUN, run, runs, up, workflows } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentHealthMockHandler(healthFrom(up)),
  getReadEnvironmentEngineMockHandler(engine),
  getListEnvironmentWorkflowsMockHandler(workflows),
  getListEnvironmentRunsMockHandler(runs),
  // Each failure of the dashboard reads its run, for the step it failed at.
  getReadEnvironmentRunMockHandler(run),
);

const page = `/projects/boutique/environments/local`;

describe("the overview of an environment", () => {
  it("counts what needs a look, as the project counted it", async () => {
    const screen = await renderApp(page);
    const main = screen.getByRole("main");

    await expect
      .element(main.getByRole("heading", { name: "Tableau de bord", level: 1 }))
      .toBeVisible();
    /** The number of a tile, alone: « 3 » must not pass for 13, 23 or 30. */
    const tile = (label: string) =>
      [...main.element().querySelectorAll("dt")]
        // Its label as read: « 24 h » holds a no-break space.
        .find((term) => term.textContent?.replace(/\s+/g, " ").trim() === label)
        ?.nextElementSibling?.textContent?.trim();
    await expect.element(main.getByText("Échoués en 24 h")).toBeVisible();
    expect(tile("Échoués en 24 h")).toBe("3");
    expect(tile("Lancés en 24 h")).toBe("30");
    expect(tile("En cours")).toBe("2");
    expect(tile("En file")).toBe("0");
    expect(tile("Dormants")).toBe("1");
    expect(tile("En pause")).toBe("0");
    await expect.element(main.getByText("1 en attente, 0 en sommeil")).toBeVisible();
  });

  it("reads its last failures again with its tiles, without a switch of tab", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const screen = await renderApp(page);
    const failures = screen.getByRole("region", { name: "Derniers échecs" });
    await expect.element(failures.getByText("fulfill-order")).toBeVisible();

    // A run of its own: the list already has the others.
    const paid = "0198f0b2-0000-7000-8000-000000000006";
    worker.use(
      getListEnvironmentRunsMockHandler({
        runs: [{ ...runs.runs[0]!, id: paid, workflow: "pay-order" }, ...runs.runs],
        next: null,
      }),
    );
    vi.advanceTimersByTime(POLL_MS.environment);

    await expect.element(failures.getByText("pay-order")).toBeVisible();
  });

  it("lists the last failures, asked of the project by status", async () => {
    let asked = "";
    worker.use(
      getListEnvironmentRunsMockHandler(({ request }) => {
        asked = new URL(request.url).search;
        return runs;
      }),
    );
    const screen = await renderApp(page);

    await expect
      .element(screen.getByRole("region", { name: "Derniers échecs" }).getByRole("link").first())
      .toBeVisible();
    expect(asked).toContain("status=failed");
  });

  it("lists its last ten failures, each with its workflow, the step it failed at and its error, whole on hover", async () => {
    let asked = "";
    worker.use(
      getListEnvironmentRunsMockHandler(({ request }) => {
        asked = new URL(request.url).search;
        return { runs: [runs.runs[0]!], next: null };
      }),
    );
    const screen = await renderApp(page);
    const line = screen.getByRole("region", { name: "Derniers échecs" }).getByRole("link");

    // Its parts are boxes of their own: a reader may put a space between them.
    await expect
      .element(line)
      .toHaveAccessibleName(/^fulfill-order\s*, à l'étape label\s*:\s*answered 500/);
    // Cut to its line, the whole of it on hover.
    await expect.element(line.getByTitle("answered 500")).toHaveTextContent("answered 500");
    expect(new URLSearchParams(asked).get("limit")).toBe("10");
  });

  it("takes the error of the run when no step failed", async () => {
    worker.use(
      getListEnvironmentRunsMockHandler({ runs: [runs.runs[0]!], next: null }),
      getReadEnvironmentRunMockHandler({
        ...run,
        steps: run.steps.filter((step) => step.status !== "failed"),
      }),
    );
    const screen = await renderApp(page);
    const line = screen.getByRole("region", { name: "Derniers échecs" }).getByRole("link");

    await expect
      .element(line)
      .toHaveAccessibleName(
        /^fulfill-order\s*:\s*POST https:\/\/carrier\.example\/labels answered 500/,
      );
  });

  it("says the workflow and the time of a failure whose run it cannot read, and leads to it", async () => {
    worker.use(
      getListEnvironmentRunsMockHandler({ runs: [runs.runs[0]!], next: null }),
      http.get("*/projects/:projectId/environments/:environmentId/runs/:runId", () =>
        HttpResponse.json({ statusCode: 500, message: "down" }, { status: 500 }),
      ),
    );
    const screen = await renderApp(page);
    const line = screen.getByRole("region", { name: "Derniers échecs" }).getByRole("link");

    await expect.element(line.getByText("fulfill-order")).toBeVisible();
    await expect.element(line).toHaveAttribute("href", `${page}/runs/${RUN}`);
    expect(line.getByText(/answered/).elements()).toEqual([]);
  });

  it("says a project with no failure, rather than show an empty block", async () => {
    worker.use(getListEnvironmentRunsMockHandler({ runs: [], next: null }));
    const screen = await renderApp(page);

    await expect
      .element(
        screen.getByRole("region", { name: "Derniers échecs" }).getByText("Aucun run échoué."),
      )
      .toBeVisible();
  });

  it("says what is wrong with an environment that cannot be read", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(
        healthFrom({ state: "closed", message: "The admin API is closed" }),
      ),
    );
    const screen = await renderApp(page);

    await expect
      .element(screen.getByRole("main").getByRole("alert"))
      .toMatchTextContent(/API d'administration fermée.*ADMIN_API_KEY · HTTP 404/);
  });

  it("says the platform does not connect to the address of an environment, and why", async () => {
    const message =
      "http://169.254.169.254 leads to 169.254.169.254, an address the platform does not connect to: link-local (169.254.0.0/16), where clouds serve the metadata of their servers";
    worker.use(getReadEnvironmentHealthMockHandler(healthFrom({ state: "blocked", message })));
    const screen = await renderApp(page);
    const alert = screen.getByRole("main").getByRole("alert");

    await expect
      .element(alert)
      .toMatchTextContent(/Adresse bloquée : l'outil ne se connecte pas à cette adresse/);
    await expect.element(alert).toMatchTextContent(message);
  });

  it("says an environment that does not answer in one card, with its cause and a retry", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(
        healthFrom({
          state: "unreachable",
          message: "http://127.0.0.1:4100 cannot be reached: ECONNREFUSED",
        }),
      ),
    );
    const screen = await renderApp(page);
    const card = screen.getByRole("main").getByRole("alert");

    await expect.element(card.getByRole("heading", { name: / ne répond pas$/ })).toBeVisible();
    await expect.element(card.getByText("Connexion refusée · 127.0.0.1:4100")).toBeVisible();
    await expect.element(card.getByRole("button", { name: "Réessayer" })).toBeVisible();
    // Nothing else of the dashboard: the card says it all.
    expect(screen.getByRole("region", { name: "Santé" }).elements()).toEqual([]);
    expect(screen.getByRole("region", { name: "Runs" }).elements()).toEqual([]);
  });

  it("says so when the API does not answer, though the web app does", async () => {
    const down = healthFrom({ state: "unreachable", message: "no answer within 5 s" });
    const site = {
      ...down.applications[0]!,
      applicationId: "0198f0b2-0000-7000-8000-0000000000f1",
      state: "up" as const,
      http: { status: 200 },
    };
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...down,
        applications: [...down.applications, site],
      }),
    );
    const screen = await renderApp(page);

    await expect.element(screen.getByRole("heading", { name: / ne répond pas$/ })).toBeVisible();
  });

  it("says an environment of web apps alone has no API, not that it has no application", async () => {
    const down = healthFrom({ state: "unreachable", message: "no answer within 5 s" });
    const site = { ...down.applications[0]!, state: "up" as const, http: { status: 200 } };
    worker.use(
      getReadEnvironmentHealthMockHandler({
        applications: [site],
        notices: down.notices,
        checkedAt: down.checkedAt,
        environment: { state: "none" },
      }),
    );
    const screen = await renderApp(`${page}/monitoring`);

    await expect.element(screen.getByRole("heading", { name: /^Aucune API dans / })).toBeVisible();
    // The web app keeps its row: it is there.
    await expect.element(screen.getByRole("region", { name: "Applications" })).toBeVisible();
  });

  it("says an environment the project does not have, with the way home", async () => {
    const screen = await renderApp(
      `/projects/boutique/environments/0198f0b2-0000-7000-8000-0000000000ff`,
    );

    await expect
      .element(screen.getByRole("heading", { name: "Environnement introuvable", level: 1 }))
      .toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Revenir aux projets" })).toBeVisible();
  });

  // As the crumb of a project that is not there, and the title of the tab: not a name that is
  // still on its way.
  it("says « Environnement introuvable » in its crumb once the projects are read, and only then", async () => {
    const read = Promise.withResolvers<void>();
    worker.use(
      http.get("*/projects", async () => {
        await read.promise;
        return HttpResponse.json({ projects: [project] });
      }),
    );
    const screen = await renderApp(
      `/projects/boutique/environments/0198f0b2-0000-7000-8000-0000000000ff`,
    );
    const crumbs = screen.getByRole("navigation", { name: "Fil d'Ariane" });

    await expect.element(crumbs.getByText("Environnement", { exact: true })).toBeVisible();
    expect(screen.getByText(/introuvable/).query()).toBeNull();

    read.resolve();
    await expect
      .element(screen.getByRole("heading", { name: "Environnement introuvable", level: 1 }))
      .toBeVisible();
    await expect
      .element(crumbs.getByText("Environnement introuvable", { exact: true }))
      .toBeVisible();
    expect(crumbs.getByText("Environnement", { exact: true }).query()).toBeNull();
  });

  it("says the project is not there on a page of its environments, with no menu of another project", async () => {
    const screen = await renderApp("/projects/nulle-part/environments/dev");

    await expect
      .element(screen.getByRole("heading", { name: "Projet introuvable", level: 1 }))
      .toBeVisible();
    const crumbs = screen.getByRole("navigation", { name: "Fil d'Ariane" });
    await expect.element(crumbs.getByText("Projet introuvable", { exact: true })).toBeVisible();
    expect(screen.getByText("Environnement introuvable").query()).toBeNull();
    expect(screen.getByRole("link", { name: "Vue du projet" }).query()).toBeNull();
  });

  it("stops the crumbs at an environment that is not there", async () => {
    const screen = await renderApp(
      `/projects/boutique/environments/0198f0b2-0000-7000-8000-0000000000ff/runs`,
    );
    const crumbs = screen.getByRole("navigation", { name: "Fil d'Ariane" });

    await expect
      .element(crumbs.getByText("Environnement introuvable", { exact: true }))
      .toBeVisible();
    expect(crumbs.getByText("Runs", { exact: true }).query()).toBeNull();
  });

  it.each([
    ["its runs", "/runs"],
    ["one of its runs", `/runs/${RUN}`],
  ])(
    "says an environment the project does not have on the page of %s, with the way home",
    async (_, path) => {
      const screen = await renderApp(
        `/projects/boutique/environments/0198f0b2-0000-7000-8000-0000000000ff${path}`,
      );

      await expect
        .element(screen.getByRole("heading", { name: "Environnement introuvable", level: 1 }))
        .toBeVisible();
      await expect
        .element(screen.getByRole("main").getByRole("link", { name: "Revenir aux projets" }))
        .toBeVisible();
    },
  );

  it.each([
    ["its runs", "/runs"],
    ["one of its runs", `/runs/${RUN}`],
  ])(
    "offers to read the projects again on the page of %s when they could not be read",
    async (_, path) => {
      worker.use(
        http.get("*/projects", () =>
          HttpResponse.json({ statusCode: 500, message: "down" }, { status: 500 }),
        ),
      );
      const screen = await renderApp(`${page}${path}`);

      await expect
        .element(screen.getByRole("main").getByRole("button", { name: "Réessayer" }))
        .toBeVisible();
    },
  );
});
