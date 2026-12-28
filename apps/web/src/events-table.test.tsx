// The events of an environment are a table of the common base (#2398): the event is frozen at the
// left, the frame scrolls inside itself, and the event whose drawer is open is the chosen row.
import "./styles.css";
import { describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentPlanMockHandler,
} from "#src/api/generated/api.msw";
import { setPreferences } from "#src/lib/preferences";
import { MAIN_API, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const LONG = "inventory.reservation.expired.because.the.customer.never.finished.paying.the.order";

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
          workflows: [],
          events: [
            { name: "order.paid", label: "A paid order" },
            { name: LONG, label: null },
          ],
        },
      },
    ],
  }),
);

const events = "/projects/boutique/environments/local/events";

describe.each([
  ["default", "Événements"],
  ["en", "Events"],
] as const)("the events table (%s)", (language, name) => {
  it("freezes the event, scrolls in its frame and marks the chosen row", async () => {
    await browser.viewport(1024, 768);
    onTestFinished(() => browser.viewport(1280, 800));
    if (language === "en") setPreferences({ language: "en" });
    const screen = await renderApp(events, language === "en" ? { keepPreferences: true } : {});
    const table = screen.getByRole("table", { name });
    await expect.element(table).toBeVisible();

    const heads = table.getByRole("rowheader").elements();
    expect(heads).toHaveLength(2);
    // The name of the event stays at the left when the table scrolls.
    for (const head of heads) expect(getComputedStyle(head).position).toBe("sticky");
    // The frame holds the scroll, the page does not move.
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );

    await screen
      .getByRole("button", { name: new RegExp(`${LONG.replaceAll(".", "\\.")}$`) })
      .click();
    const rows = table.getByRole("row").elements();
    const chosen = rows.filter((row) => row.getAttribute("data-state") === "selected");
    expect(chosen).toHaveLength(1);
    expect(chosen[0]?.textContent).toContain(LONG);
  });
});
