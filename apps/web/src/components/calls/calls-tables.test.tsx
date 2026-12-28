// The two tables of the calls of the routes, on the common table (#2398, #2522): the problems of a
// workflow, and the calls by workflow. Written from the rule of the common table in
// `docs/dev/interface.md`: the table is named and scrolls inside its frame, which says that columns are
// left, the name of a row stays in view, and a table in a card keeps the ground of its card.
import "../../styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { RouterProvider } from "@tanstack/react-router";
import { HttpResponse, http } from "msw";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import type { AdminCalls } from "#src/api/generated/api.schemas";
import { CallProblems } from "#src/components/calls/call-problems";
import { RouteCalls } from "#src/components/calls/route-calls";
import { showLanguage } from "#src/i18n/i18n";
import { createQueryClient } from "#src/query-client";
import { mockApi } from "#src/testing";

const place = { project: "shop", environment: "local", projectId: "1", environmentId: "2" };
const LONG_NAME = "A workflow whose name is long enough to widen a table of six columns";
const at = new Date().toISOString();
const calls: AdminCalls = {
  hours: 24,
  since: at,
  workflows: [
    {
      slug: "log-in",
      completed: 4,
      refused: 0,
      failed: 2,
      lastProblem: { at, status: 500 },
      lastFailedAt: at,
    },
    {
      slug: "long",
      completed: 1,
      refused: 3,
      failed: 0,
      lastProblem: { at, status: 401 },
      lastFailedAt: null,
    },
  ],
};
const names = new Map([
  ["log-in", "Log in"],
  ["long", LONG_NAME],
]);
const problems = {
  problems: [
    {
      id: "a1",
      at,
      status: 500,
      message: "The secret is missing or shorter than 32 characters",
      traceId: "4bf9",
    },
    { id: "a2", at, status: 401, message: "Wrong email or password", traceId: null },
  ],
};

mockApi(
  http.get("*/projects/:projectId/environments/:environmentId/calls/problems*", () =>
    HttpResponse.json(problems),
  ),
);

type Query = ComponentProps<typeof RouteCalls>["calls"];
const query = {
  data: calls,
  isPending: false,
  isPlaceholderData: false,
  error: null,
  refetch: () => 0,
};

async function show(which: "problems" | "calls") {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <div style={{ width: "100%" }}>
          {which === "problems" ? (
            <CallProblems
              place={place}
              slug="log-in"
              name="Log in"
              route="POST /auth/login"
              recent={null}
              application="api"
            />
          ) : (
            // A hand-made answer of the query: the table reads `data` and `isPlaceholderData` only.
            <RouteCalls
              place={place}
              calls={query as unknown as Query}
              names={names}
              parts={null}
            />
          )}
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

describe.each([
  ["en", "Last calls refused or failed", "Route calls by workflow", "Show the next columns"],
  [
    "fr",
    "Derniers appels refusés ou échoués",
    "Appels de routes par workflow",
    "Voir les colonnes suivantes",
  ],
] as const)("the tables of the calls (%s)", (language, problemsName, callsName, next) => {
  it("names the frame of the problems of a workflow and says that columns are left at 390 px", async () => {
    await showLanguage(language);
    await page.viewport(390, 800);
    const { container } = await show("problems");
    await expect.element(page.getByRole("region", { name: problemsName })).toBeVisible();
    await expect.element(page.getByRole("button", { name: next })).toBeVisible();
    expect(page.getByRole("columnheader").elements()).toHaveLength(5);
    expect(frameOf(container)?.scrollWidth).toBeGreaterThan(frameOf(container)?.clientWidth ?? 0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("keeps the name of a workflow in view when the calls scroll at 390 px", async () => {
    await showLanguage(language);
    await page.viewport(390, 800);
    const { container } = await show("calls");
    await expect.element(page.getByRole("region", { name: callsName })).toBeVisible();
    expect(page.getByRole("columnheader").elements()).toHaveLength(6);
    const name = page.getByRole("rowheader", { name: "Log in" }).element();
    const left = name.getBoundingClientRect().left;
    const frame = frameOf(container);
    if (frame) frame.scrollLeft = frame.scrollWidth;
    await paint();
    expect(name.getBoundingClientRect().left).toBe(left);
    expect(name.getBoundingClientRect().width).toBeLessThanOrEqual(7.5 * 16 + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("keeps the ground of its card, and the colour of the row under the pointer", async () => {
    await showLanguage(language);
    document.documentElement.classList.add("dark");
    await show("calls");
    const pageGround = ground(document.body);
    const row = page.getByRole("rowheader", { name: "Log in" });
    const head = page.getByRole("columnheader").first().element();
    expect(ground(head)).not.toBe(pageGround);
    expect(ground(row.element())).toBe(ground(head));
    await row.hover();
    await paint();
    expect(ground(row.element())).not.toBe(ground(head));
  });
});
