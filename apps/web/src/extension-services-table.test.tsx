// The table of the services of a project is drawn on the common base (#2398): the name of the
// service is the head of its row and frozen, the columns keep a width, and the frame takes the
// keyboard when the page is narrower than the table.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getGetRepositoryMockHandler,
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import { linkedRepository, project as base, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const project = {
  ...base,
  environments: base.environments.map((environment) => ({ ...environment, branch: "dev" })),
};
const repository = {
  ...linkedRepository,
  workspace: {
    defaultBranch: "dev",
    branches: [{ name: "dev", head: "1".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" }],
  },
};
const CODE = { key: "project", name: null };
const SMTP = { key: "neithly-com--smtp", name: "SMTP" };
const askedBy = [
  { key: "acme--stripe", id: "acme/stripe", name: "Stripe", allowed: true, unanswered: [] },
];

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler(repository),
  getListExtensionsMockHandler({ extensions: [], unread: 0 }),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json({ screens: [] })),
  http.get("*/marketplace", () =>
    HttpResponse.json({ fetchedAt: null, stale: false, extensions: [] }),
  ),
  http.get("*/session", () => HttpResponse.json(signedIn)),
  http.get("*/projects/:projectId/extensions", () =>
    HttpResponse.json({ branch: "dev", extensions: [] }),
  ),
  http.get("*/projects/:projectId/services", () =>
    HttpResponse.json({
      branch: "dev",
      services: [
        { service: "email", brought: null, who: SMTP, options: [SMTP, CODE], askedBy },
        { service: "files", brought: null, who: CODE, options: [CODE], askedBy },
      ],
    }),
  ),
);

afterEach(() => page.viewport(1280, 900));

describe("the table of the services of a project", () => {
  const name = "Services demandés par les extensions";
  it("heads its rows and keeps its columns at 1024 px", async () => {
    await page.viewport(1024, 800);
    const screen = await renderApp("/projects/boutique/settings?tab=services");
    await expect.element(screen.getByRole("table", { name })).toBeVisible();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const table = screen.container.querySelector("table");
    if (!table) throw new Error("no table");
    const heads = [...table.querySelectorAll("tbody th")];
    expect(heads).toHaveLength(2);
    for (const head of heads) {
      expect(head.getAttribute("scope")).toBe("row");
      expect(getComputedStyle(head).position).toBe("sticky");
    }
    const widths = [...table.querySelectorAll("thead th")].map(
      (th) => th.getBoundingClientRect().width,
    );
    expect(widths).toHaveLength(3);
    // The column of the choice never goes under 16 rem , the first is 12 rem .
    expect(widths[0]).toBeGreaterThanOrEqual(12 * rem);
    expect(widths[1]).toBeGreaterThanOrEqual(16 * rem);
  });

  it("is reachable by keyboard when a phone is narrower than it", async () => {
    await page.viewport(390, 800);
    const screen = await renderApp("/projects/boutique/settings?tab=services");
    const frame = screen.getByRole("region", { name });
    await expect.element(frame).toHaveAttribute("tabindex", "0");
  });
});
