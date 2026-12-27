import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Project } from "#src/api/generated/api.schemas";
import { setPreferences } from "#src/lib/preferences";
import { engine, project, runs, workflows } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

/** A project of `count` applications, each deployed and connected in Local. */
function projectOf(count: number, slug = "groupe", name = "Groupe Lumière"): Project {
  const applications = Array.from({ length: count }, (_, index) => ({
    id: `0198f0b2-0000-7000-8000-${String(index).padStart(12, "0")}`,
    slug: `app-${index + 1}`,
    name: `Application ${index + 1}`,
    type: index % 2 === 0 ? ("api" as const) : ("web" as const),
    group: null,
    missingSince: null,
    upcoming: false,
  }));
  const local = project.environments[0]!;
  return {
    ...project,
    slug,
    name,
    applications,
    environments: [
      {
        ...local,
        deployments: applications.map((application) => ({
          applicationId: application.id,
          url: `http://localhost:3000/${application.slug}`,
          connected: true,
          keySetAt: "2026-11-10T09:00:00.000Z",
        })),
      },
    ],
  };
}

const worker = mockApi(
  http.get("*/projects/:projectId/environments/:environmentId/workflows", () =>
    HttpResponse.json(workflows),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/engine", () =>
    HttpResponse.json(engine),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/runs", () => HttpResponse.json(runs)),
);

const sidebarOf = (screen: Awaited<ReturnType<typeof renderApp>>) =>
  screen.getByRole("navigation", { name: "Navigation" });

const scrollerOf = (screen: Awaited<ReturnType<typeof renderApp>>) => {
  const element = sidebarOf(screen).element().querySelector<HTMLElement>("[data-scroll]");
  if (!element) throw new Error("no scrolling part");
  return element;
};

const open = async (projects: Project[], height: number) => {
  await browser.viewport(1366, height);
  onTestFinished(() => browser.viewport(1280, 800));
  worker.use(getListProjectsMockHandler({ projects }));
  const first = projects[0]!;
  return renderApp(`/projects/${first.slug}/environments/local/runs`);
};

describe("the applications of a tall project in the sidebar (#2424)", () => {
  it("counts the applications beside the title and fades the bottom once the menu scrolls", async () => {
    const screen = await open([projectOf(30)], 768);

    await expect.element(sidebarOf(screen).getByText("30", { exact: true })).toBeVisible();
    await expect.element(screen.getByTestId("sidebar-fade")).toBeInTheDocument();
  });

  it("shows neither the count nor the fade while the menu fits", async () => {
    const screen = await open([projectOf(2)], 1200);

    await expect
      .element(sidebarOf(screen).getByRole("link", { name: /Application 2/ }))
      .toBeVisible();
    await expect.element(sidebarOf(screen).getByText("2", { exact: true })).not.toBeInTheDocument();
    await expect.element(screen.getByTestId("sidebar-fade")).not.toBeInTheDocument();
  });

  it("drops the fade at the end of the list, and keeps the count", async () => {
    const screen = await open([projectOf(30)], 768);
    await expect.element(screen.getByTestId("sidebar-fade")).toBeInTheDocument();

    const scroller = scrollerOf(screen);
    scroller.scrollTop = scroller.scrollHeight;

    await expect.element(screen.getByTestId("sidebar-fade")).not.toBeInTheDocument();
    await expect.element(sidebarOf(screen).getByText("30", { exact: true })).toBeVisible();
  });

  it("measures again when the window changes size", async () => {
    const screen = await open([projectOf(8)], 1200);
    await expect.element(screen.getByTestId("sidebar-fade")).not.toBeInTheDocument();

    await browser.viewport(1366, 500);

    await expect.element(sidebarOf(screen).getByText("8", { exact: true })).toBeVisible();
    await expect.element(screen.getByTestId("sidebar-fade")).toBeInTheDocument();
  });

  it("puts the count in the place of the title on the rail, and keeps the fade", async () => {
    const screen = await open([projectOf(30)], 768);
    setPreferences({ sidebar: "closed" });

    await expect.element(sidebarOf(screen).getByText("30 applications")).toBeInTheDocument();
    await expect.element(screen.getByTestId("sidebar-fade")).toBeInTheDocument();
  });

  it("keeps a row reached by the keyboard out from under the fade", async () => {
    const screen = await open([projectOf(30)], 768);
    await expect.element(screen.getByTestId("sidebar-fade")).toBeInTheDocument();
    const scroller = scrollerOf(screen);
    const fade = screen.getByTestId("sidebar-fade").element().getBoundingClientRect().height;
    expect(parseFloat(getComputedStyle(scroller).scrollPaddingBottom)).toBeGreaterThanOrEqual(fade);

    // A row below the edge, once focused, scrolls into view, above the edge.
    const last = sidebarOf(screen)
      .getByRole("link", { name: /^Application 12 / })
      .element();
    (last as HTMLElement).focus();
    expect(
      scroller.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom,
    ).toBeGreaterThanOrEqual(fade - 1);
  });
});
