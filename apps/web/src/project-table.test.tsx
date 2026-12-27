// The list of projects on the common table (issue #2398, sheet 8 of step 3): with 8 environments the
// name stays in view and the frame scrolls sideways, never the page; a long name is cut with its
// whole value; a tag that does not fit is hidden whole, never cut in two; under 64 rem of the page
// the cards stay.
import "./styles.css";
import { describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentHealthMockHandler,
} from "#src/api/generated/api.msw";
import type { Project } from "#src/api/generated/api.schemas";
import { setPreferences } from "#src/lib/preferences";
import { healthFrom, project, up } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const NAMES = [
  "Dev",
  "Staging",
  "Production",
  "Recette",
  "Préproduction",
  "Démo",
  "Bac à sable",
  "Formation",
];
const LONG = "Migration de l’ancien système de gestion des commandes clients";

const environments = NAMES.map((name, index) => ({
  ...project.environments[0]!,
  id: `0198f0b2-0000-7000-8000-0000000001${String(index).padStart(2, "0")}`,
  slug: name.toLowerCase().replaceAll(" ", "-"),
  name,
  deployedByTool: true,
  deployments: [],
}));

const many: Project = {
  ...project,
  name: LONG,
  description: "Reprise des données historiques de 2004 à 2019, en plusieurs lots",
  tags: ["prod", "b2c", "migration", "historique", "finance", "interne", "client", "archive"],
  environments,
};

mockApi(
  getListProjectsMockHandler({ projects: [many] }),
  getReadEnvironmentHealthMockHandler(healthFrom(up)),
);

async function listAt(width: number) {
  await browser.viewport(width, 800);
  onTestFinished(() => browser.viewport(1280, 800));
  setPreferences({ projectsView: "list" });
  const screen = await renderApp("/", { keepPreferences: true });
  await expect.poll(() => document.querySelector("main [role=table], main table")).not.toBeNull();
  return screen;
}

const frame = () => document.querySelector<HTMLElement>("main table")?.parentElement ?? undefined;

describe("the list of projects with 8 environments", () => {
  it("scrolls inside its frame and never widens the page, at 1366 px", async () => {
    await listAt(1366);
    await expect.poll(() => frame()).toBeDefined();
    const element = frame()!;
    expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
    expect(getComputedStyle(element).overflowX).toBe("auto");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("keeps the name in view when the frame scrolls to the end", async () => {
    await listAt(1366);
    await expect.poll(() => frame()).toBeDefined();
    const element = frame()!;
    element.scrollLeft = element.scrollWidth;
    const name = document.querySelector<HTMLElement>("main th[scope=row] a")!;
    const box = name.getBoundingClientRect();
    expect(box.width).toBeGreaterThan(40);
    expect(box.left).toBeGreaterThanOrEqual(element.getBoundingClientRect().left);
    expect(box.right).toBeLessThanOrEqual(element.getBoundingClientRect().left + 20 * 16 * 1.5);
  });

  it("gives each environment 8 rem at least", async () => {
    await listAt(1366);
    await expect.poll(() => frame()).toBeDefined();
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const heads = [...document.querySelectorAll<HTMLElement>("main thead th")].slice(1, 1 + 8);
    for (const head of heads)
      expect(head.getBoundingClientRect().width).toBeGreaterThanOrEqual(8 * rem - 1);
  });

  it("cuts a long name with its whole value, on one line", async () => {
    await listAt(1366);
    await expect.poll(() => frame()).toBeDefined();
    const cut = document.querySelector<HTMLElement>(`main th[scope=row] [title="${LONG}"]`)!;
    expect(cut.scrollWidth).toBeGreaterThan(cut.clientWidth);
    expect(cut.getBoundingClientRect().height).toBeLessThan(30);
  });

  it("never cuts a tag in two: those that do not fit are hidden whole", async () => {
    await listAt(1366);
    await expect.poll(() => frame()).toBeDefined();
    const list = document.querySelector<HTMLElement>("main th[scope=row] ul")!;
    expect(list.title).toBe(many.tags.join(", "));
    const box = list.getBoundingClientRect();
    expect(box.height).toBeLessThanOrEqual(22.5);
    const tags = [...list.querySelectorAll("li")];
    const shown = tags.filter((tag) => tag.getBoundingClientRect().top < box.bottom - 1);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(tags.length);
    // A tag that shows is whole, inside the line.
    for (const tag of shown) {
      expect(tag.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.bottom + 0.5);
      expect(tag.getBoundingClientRect().right).toBeLessThanOrEqual(box.right + 0.5);
    }
  });

  it("keeps the 16 px of a state icon in a link squeezed to a few pixels", async () => {
    await listAt(1366);
    // `size-4` as the console draws it, from a probe.
    const probe = document.body.appendChild(document.createElement("span"));
    probe.className = "size-4 inline-block";
    const size = probe.getBoundingClientRect().width;
    probe.remove();
    const icons = () => [...document.querySelectorAll('main td a svg[class*="lucide-circle"]')];
    await expect.poll(() => icons().length).toBeGreaterThan(0);
    // A link far narrower than its icon: without `shrink-0` the flex row would shrink the icon.
    for (const icon of icons()) {
      const link = icon.closest("a")!;
      link.style.width = "4px";
      expect(link.getBoundingClientRect().width).toBeLessThan(size);
      expect(icon.getBoundingClientRect().width).toBeCloseTo(size, 1);
    }
  });

  it("keeps the corner of the project column in view when the frame scrolls", async () => {
    await listAt(1366);
    await expect.poll(() => frame()).toBeDefined();
    const element = frame()!;
    element.scrollLeft = element.scrollWidth;
    const corner = document.querySelector<HTMLElement>("main thead th")!;
    expect(corner.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      element.getBoundingClientRect().left - 1,
    );
    expect(corner.getBoundingClientRect().left).toBeLessThan(
      element.getBoundingClientRect().left + 20,
    );
  });

  it("keeps the cards under 64 rem of the page, with the page still", async () => {
    await listAt(390);
    await expect.poll(() => document.querySelector("main [role=table]")).not.toBeNull();
    expect(document.querySelector("main table")).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
});
