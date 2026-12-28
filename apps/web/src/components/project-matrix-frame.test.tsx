// The matrix of a project on the common table frame (#2528): the application stays at the left
// while the environments scroll, a group is one row over every column, and the arrow says
// « environment », in both languages.
import "../styles.css";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentHealthMockHandler,
} from "#src/api/generated/api.msw";
import type { Project } from "#src/api/generated/api.schemas";
import { setPreferences } from "#src/lib/preferences";
import { health, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const environments = Array.from({ length: 6 }, (_, at) => ({
  ...project.environments[0]!,
  id: `0198f0b2-0000-7000-8000-0000000000f${at}`,
  slug: `env-${at}`,
  name: `Env ${at}`,
  deployments: [],
}));
const wide: Project = {
  ...project,
  environments,
  applications: [
    ...project.applications,
    {
      ...project.applications[0]!,
      id: "0198f0b2-0000-7000-8000-0000000000a9",
      slug: "site",
      name: "Site",
      group: "Public",
    },
  ],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [wide] }),
  getReadEnvironmentHealthMockHandler({
    ...health,
    environment: { state: "none" },
    applications: [],
  }),
);
void worker;

const paint = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

describe("the matrix of a project", () => {
  it("keeps the application in view and names the arrow, in French", async () => {
    await page.viewport(1024, 800);
    const screen = await renderApp("/projects/boutique");
    const name = screen.getByRole("rowheader", { name: /API principale/ });
    await expect.element(name).toBeVisible();
    const frame = document.querySelector<HTMLElement>("div[class*='overflow-x-auto']");
    const left = name.element().getBoundingClientRect().left;
    expect(frame!.scrollWidth).toBeGreaterThan(frame!.clientWidth);
    frame!.scrollLeft = 400;
    await paint();
    expect(name.element().getBoundingClientRect().left).toBe(left);
    await expect
      .element(screen.getByRole("button", { name: "Voir l’environnement suivant" }))
      .toBeVisible();
  });

  it("draws a group as one cell over every column, and names the arrow, in English", async () => {
    await page.viewport(1024, 800);
    setPreferences({ language: "en" });
    const screen = await renderApp("/projects/boutique", { keepPreferences: true });
    await expect.element(screen.getByRole("rowheader", { name: /Site/ })).toBeVisible();
    const group = document.querySelector("th[scope='colgroup']");
    expect(group?.textContent).toBe("Public");
    expect(group?.getAttribute("colspan")).toBe(String(environments.length + 1));
    await expect
      .element(screen.getByRole("button", { name: "Show the next environment" }))
      .toBeVisible();
  });
});
