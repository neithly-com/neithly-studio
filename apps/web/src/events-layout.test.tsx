import "./styles.css";
import { describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentPlanMockHandler,
} from "#src/api/generated/api.msw";
import { MAIN_API, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const LONG = "inventory.reservation.expired.because.the.customer.never.finished.paying.the.order";
const SLUG = "a-very-long-workflow-slug-that-goes-on-and-on-and-on-and-on";

// An event nothing uses (its three cells say a dash) beside one whose workflow has a long name:
// the table is wider than the page, and scrolls inside its own frame.
mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentPlanMockHandler({
    applications: [
      {
        applicationId: MAIN_API,
        source: "live",
        readAt: "2026-11-12T09:00:00.000Z",
        plan: {
          id: "api",
          port: 3000,
          serves: { root: true, modules: [] },
          workflows: [
            {
              slug: SLUG,
              name: SLUG,
              version: 1,
              inRequest: false,
              versions: [
                {
                  version: 1,
                  trigger: { type: "event", event: "order.paid" },
                  emits: [LONG],
                  waits: [],
                },
              ],
            },
          ],
          events: [
            { name: "order.paid", label: "Une commande est payée" },
            { name: LONG, label: null },
          ],
        },
      },
    ],
  }),
);

describe("the events on a tablet", () => {
  it("never make the page wider than the screen, whatever the table holds", async () => {
    await browser.viewport(1024, 768);
    onTestFinished(() => browser.viewport(1280, 800));
    const screen = await renderApp("/projects/boutique/environments/local/events");
    const table = screen.getByRole("table", { name: "Événements" });
    await expect.element(table).toBeVisible();

    // The table is wider than its frame, which scrolls itself…
    const frame = table.element().parentElement!;
    expect(frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    // …and a hidden label inside a cell far off to the right (the dash of an empty cell says
    // its meaning to a screen reader) is not a scrollable edge of the page.
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );
  });
});

describe("the events on a phone", () => {
  it("wrap a long unbroken name inside its card, the page staying as wide as the screen", async () => {
    await browser.viewport(390, 844);
    onTestFinished(() => browser.viewport(1280, 800));
    const screen = await renderApp("/projects/boutique/environments/local/events");
    const name = screen.getByRole("button", { name: `Ouvrir l'événement ${LONG}` });
    await expect.element(name).toBeVisible();
    const card = name.element().closest("li")!;
    expect(name.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      card.getBoundingClientRect().right,
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );
  });
});
