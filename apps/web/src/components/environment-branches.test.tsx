// The branches of the environments, on the common table (#2398, no. 34). Written from the approved
// sheets (`34-reglages-depot-branches-*`) and the rule of the common table in `docs/dev/interface.md`:
// the name of the environment stays in view when the table scrolls, a very long branch is cut with its
// whole name in its title and never widens the page, and the table keeps the ground of its card.
import "../styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { RouterProvider } from "@tanstack/react-router";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import type { Project } from "#src/api/generated/api.schemas";
import { EnvironmentBranches } from "#src/components/environment-branches";
import { showLanguage } from "#src/i18n/i18n";
import { createQueryClient } from "#src/query-client";
import { localRepository, project } from "#src/test-fixtures";

const LONG_BRANCH = `feature/${"a-very-long-branch-name-".repeat(6)}end`;
const LONG_NAME = "Customer demonstration environment of the north region";
const [first] = project.environments;

const environments = (names: string[]): Project["environments"] =>
  names.map((name, at) => ({
    ...(first as NonNullable<typeof first>),
    id: `0198f0b2-0000-7000-8000-0000000001${String(at).padStart(2, "0")}`,
    slug: `env-${at}`,
    name,
    branch: at === 0 ? LONG_BRANCH : `branch-${at}`,
    protected: at % 2 === 0,
  }));

async function show(names: string[]) {
  await showLanguage("en");
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <div style={{ width: "100%" }}>
          <EnvironmentBranches
            project={{ ...project, environments: environments(names) }}
            repository={localRepository}
          />
        </div>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const paint = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
const frameOf = (container: Element) =>
  container.querySelector<HTMLElement>("div[class*='overflow-x-auto']");
const ground = (element: Element) => getComputedStyle(element).backgroundColor;

afterEach(async () => {
  document.documentElement.classList.remove("dark");
  await page.viewport(1280, 800);
});

describe("the branches of the environments", () => {
  it("keeps the name of the environment in view when the table scrolls at 390 px", async () => {
    await page.viewport(390, 800);
    const { container } = await show([LONG_NAME, "Staging", "Production"]);
    const frame = frameOf(container);
    expect(frame?.scrollWidth).toBeGreaterThan(frame?.clientWidth ?? 0);
    const name = page.getByRole("rowheader", { name: "Staging" }).element();
    const at = name.getBoundingClientRect().left;
    if (frame) frame.scrollLeft = frame.scrollWidth;
    await paint();
    expect(name.getBoundingClientRect().left).toBe(at);
    expect(name.getBoundingClientRect().width).toBeLessThanOrEqual(7.5 * 15 + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("cuts a very long branch, whole in its title, without widening the page", async () => {
    await page.viewport(390, 800);
    const { container } = await show(["Development", "Staging"]);
    const cut = container.querySelector<HTMLElement>(`[title="${LONG_BRANCH}"]`);
    expect(cut).not.toBeNull();
    expect(cut?.scrollWidth).toBeGreaterThan(cut?.clientWidth ?? 0);
    expect(cut?.getBoundingClientRect().width).toBeLessThanOrEqual(16 * 15 + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("keeps the ground of its card under the frozen column and the titles", async () => {
    document.documentElement.classList.add("dark");
    const { container } = await show(["Development", "Staging"]);
    const card = container.querySelector("section") as Element;
    const pageGround = getComputedStyle(document.body).backgroundColor;
    expect(ground(card)).not.toBe(pageGround);
    expect(ground(page.getByRole("rowheader", { name: "Staging" }).element())).toBe(ground(card));
    expect(ground(page.getByRole("columnheader", { name: "Branch" }).element())).toBe(ground(card));
  });
});
