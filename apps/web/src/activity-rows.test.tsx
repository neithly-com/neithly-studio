// The rows of « Activité » as the approved mockup draws them (ménage des écrans, point 2): a dot
// for the state, the name and its detail, and at the right the button that puts it right. They
// are on the pages of an environment as in the editor, and the button counts what failed.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Job, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, localRepository, onTheTool, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "4e1f0c2d3b5a69788796a5b4c3d2e1f001234567";
const SOON = { timeout: 5000 };
const ENVIRONMENT = "/projects/boutique/environments/production";

// Dev runs `main`, the branch the pages outside the editor take: the repository has no other.
const withDev = {
  ...onTheTool(project),
  environments: onTheTool(project).environments.map((environment) =>
    environment.deployedByTool
      ? { ...environment, slug: "dev", name: "Dev", branch: "main" }
      : environment,
  ),
};

let repository: Repository;
let jobs: Partial<Record<Job["kind"], Job[]>>;
let devApplications: { status: "running" | "stopped" }[];
const sent: string[] = [];

const job = (
  kind: Job["kind"],
  status: Job["status"],
  failedStep?: Job["steps"][number]["name"],
) => ({
  id: "0198f0b2-0000-7000-8000-0000000000bc",
  kind,
  branch: "main",
  commit: HEAD,
  status,
  createdAt: "2026-12-15T10:00:00.000Z",
  startedAt: "2026-12-15T10:00:00.000Z",
  endedAt: status === "running" ? null : "2026-12-15T10:01:00.000Z",
  steps: (["checkout", "install", "checks"] as const).map((name) => ({
    name,
    status: name === failedStep ? ("failed" as const) : ("passed" as const),
    startedAt: "2026-12-15T10:00:00.000Z",
    endedAt: null,
    exitCode: name === failedStep ? 1 : null,
    output: "",
  })),
});

mockApi(
  getListProjectsMockHandler({ projects: [withDev] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/jobs", ({ request }) => {
    // The checks, as the badge of the checks asks for them: no kind.
    const kind = (new URL(request.url).searchParams.get("kind") ?? "checks") as Job["kind"];
    return HttpResponse.json({ jobs: jobs[kind] ?? [] });
  }),
  http.post("*/projects/:projectId/repository/checks", () => {
    sent.push("checks");
    return HttpResponse.json(job("checks", "running"), { status: 202 });
  }),
  http.post("*/projects/:projectId/repository/tests", () => {
    sent.push("tests");
    return HttpResponse.json(job("tests", "running"), { status: 202 });
  }),
  http.get("*/projects/:projectId/environments/:environmentId/dev", () =>
    HttpResponse.json({
      branch: "main",
      head: HEAD,
      commit: HEAD,
      deployedAt: "2026-12-15T10:00:00.000Z",
      job: null,
      applications: devApplications.map((application, index) => ({
        applicationId: `app-${index}`,
        name: "api",
        slug: "api",
        restarts: 0,
        startedAt: null,
        output: "",
        ...application,
      })),
    }),
  ),
);

beforeEach(() => {
  repository = localRepository;
  jobs = {};
  devApplications = [{ status: "running" }];
  sent.length = 0;
});

const menu = async (path: string) => {
  const screen = await renderApp(path);
  const activity = screen.getByRole("button", { name: /^Activité/ });
  await expect.element(activity, SOON).toBeVisible();
  await activity.click();
  return {
    screen,
    activity,
    popup: screen.getByRole("dialog", { name: "Activité de la branche" }),
  };
};

describe("the rows of the Activity menu", () => {
  it("lists the jobs of the branch on the page of an environment, with a dot, a detail and a button", async () => {
    jobs.checks = [job("checks", "failed", "install")];
    const { popup } = await menu(ENVIRONMENT);

    const failed = popup.getByRole("group", { name: "Vérifications de la branche main" });
    await expect.element(failed, SOON).toMatchTextContent(/Vérifications en échec/);
    await expect.element(failed).toMatchTextContent(/Installation \(pnpm install\), il y a /);
    await expect.element(failed.getByRole("button", { name: "Relancer" })).toBeVisible();
    // Never run: the hollow circle, and « Lancer » for the tests.
    const tests = popup.getByRole("group", { name: "Tests de la branche main" });
    await expect.element(tests).toMatchTextContent(/Aucun test lancé sur cette branche/);
    await expect.element(tests.getByRole("button", { name: "Lancer" })).toBeVisible();
    // Dev answers: its row, green, says how many applications.
    const dev = popup.getByRole("group", { name: "Dev" });
    await expect.element(dev).toMatchTextContent(/Répond · 1 application/);
    expect(dev.element().querySelector(".bg-status-completed")).not.toBeNull();
  });

  it("draws the state as a colored dot: red for a failure, amber for a warning, hollow for never run", async () => {
    jobs.checks = [job("checks", "failed", "install")];
    const { popup } = await menu(ENVIRONMENT);

    await expect.element(popup.getByRole("group", { name: /^Vérifications/ }), SOON).toBeVisible();
    const dotOf = (name: string | RegExp) =>
      popup.getByRole("group", { name }).element().querySelector("span[aria-hidden]")!.className;
    expect(dotOf(/^Vérifications/)).toContain("bg-status-failed");
    expect(dotOf("Sans dépôt distant")).toContain("bg-status-waiting");
    expect(dotOf(/^Tests/)).toContain("border-muted-foreground");
    expect(dotOf("Dev")).toContain("bg-status-completed");
  });

  it("goes from what fails to what is well, as the mockup lists them", async () => {
    jobs.checks = [job("checks", "failed", "install")];
    const { popup } = await menu(ENVIRONMENT);

    await expect.element(popup.getByRole("group", { name: "Dev" }), SOON).toBeVisible();
    const order = popup
      .getByRole("group")
      .elements()
      .sort((a, b) => Number(getComputedStyle(a).order) - Number(getComputedStyle(b).order))
      .map((row) => row.getAttribute("aria-label"));
    expect(order).toEqual([
      "Vérifications de la branche main",
      "Sans dépôt distant",
      "Tests de la branche main",
      "Dev",
    ]);
  });

  it("runs the checks again from the button of its row, which is where it counts: red, with the number", async () => {
    jobs.checks = [job("checks", "failed", "install")];
    const { screen, popup } = await menu(ENVIRONMENT);

    const activity = screen.getByRole("button", { name: "Activité · 1" });
    await expect.element(activity, SOON).toBeVisible();
    expect(activity.element().className).toContain("text-status-failed");
    await popup.getByRole("button", { name: "Relancer" }).click();
    await expect.poll(() => sent, SOON).toEqual(["checks"]);
  });

  it("runs the tests from « Lancer », and the checks from « Vérifier » while none ran", async () => {
    const { popup } = await menu(ENVIRONMENT);

    await popup.getByRole("button", { name: "Lancer" }).click();
    await popup.getByRole("button", { name: "Vérifier" }).click();
    await expect.poll(() => sent, SOON).toEqual(["tests", "checks"]);
  });

  it("offers « Relier un dépôt » on a project without a remote, and not once there is one", async () => {
    const { popup, screen } = await menu(ENVIRONMENT);

    const row = popup.getByRole("group", { name: "Sans dépôt distant" });
    await expect.element(row).toMatchTextContent(/Le code n'existe que sur le serveur d'exécution/);
    await expect.element(row.getByRole("link", { name: "Relier un dépôt" })).toBeVisible();
    await screen.unmount();

    repository = linkedRepository;
    const linked = await menu(ENVIRONMENT);
    await expect
      .element(linked.popup.getByRole("group", { name: "Dépôt distant" }), SOON)
      .toBeVisible();
    expect(linked.popup.getByRole("link", { name: "Relier un dépôt" }).elements()).toEqual([]);
  });

  it("says nothing of Dev when no application answers", async () => {
    devApplications = [{ status: "stopped" }];
    const { popup } = await menu(ENVIRONMENT);

    await expect
      .element(popup.getByRole("group", { name: "Tests de la branche main" }), SOON)
      .toBeVisible();
    expect(popup.getByRole("group", { name: "Dev" }).elements()).toEqual([]);
  });

  it("is grey, with no number, when nothing failed", async () => {
    const { activity } = await menu(ENVIRONMENT);

    expect(activity.element().textContent).toBe("Activité");
    expect(activity.element().className).toContain("text-muted-foreground");
  });
});
