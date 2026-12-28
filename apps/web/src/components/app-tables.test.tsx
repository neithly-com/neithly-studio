// The routes and the log of an API are drawn on the common table base (#2398): they scroll inside
// their frame, never in the page, keep the first column in view, and keep leaving out the columns
// a narrow panel cannot hold, by the same container queries as before.
import "../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import type { AdminLogs, AdminMetrics } from "#src/api/generated/api.schemas";
import { LogTable } from "#src/components/app-logs-table";
import { Routes } from "#src/components/app-routes-table";
import { showLanguage } from "#src/i18n/i18n";

const place = { project: "p", environment: "e", projectId: "1", environmentId: "2" };
const long = "/projects/{project}/environments/{environment}/applications/{application}/runs";
const metrics = {
  window: "1h",
  unmatched: [],
  routes: [
    {
      method: "GET",
      route: long,
      requests: [1, 2, 3],
      clientErrors: [0],
      serverErrors: [1],
      durations: { p50: 12, p95: 85, p99: 240 },
    },
  ],
} as unknown as AdminMetrics;
const lines: AdminLogs["lines"] = [
  {
    seq: 1,
    time: "2026-01-01T10:20:30.123Z",
    level: "error",
    message: `a very long message ${"word ".repeat(40)}`,
    traceId: null,
    runId: null,
    text: "{}",
    truncated: false,
  },
];

afterEach(() => page.viewport(1280, 800));

const visibleHeads = (container: Element) =>
  [...container.querySelectorAll("thead th")].filter((th) => th.checkVisibility()).length;

describe("the routes of an API", () => {
  it.each(["en", "fr"] as const)(
    "stay in the page on a phone and keep the route in view (%s)",
    async (language) => {
      await showLanguage(language);
      await page.viewport(390, 800);
      const screen = await render(
        <div className="@container w-full">
          <Routes data={metrics} />
        </div>,
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      const first = screen.container.querySelector("tbody th[scope=row]")!;
      expect(getComputedStyle(first).position).toBe("sticky");
      expect(first.getBoundingClientRect().width).toBeLessThanOrEqual(7.5 * 16 + 1);
      // The panel is narrow: neither the course nor the outer percentiles are drawn.
      expect(visibleHeads(screen.container)).toBe(5);
    },
  );

  it("draw all their columns in a wide panel", async () => {
    await showLanguage("en");
    await page.viewport(1280, 800);
    const screen = await render(
      <div className="@container w-full">
        <Routes data={metrics} />
      </div>,
    );
    expect(visibleHeads(screen.container)).toBe(8);
  });
});

describe("the log of an API", () => {
  it.each(["en", "fr"] as const)(
    "wraps a long message and keeps the hour in view on a phone (%s)",
    async (language) => {
      await showLanguage(language);
      await page.viewport(390, 800);
      const screen = await render(
        <LogTable lines={lines} place={place} timeZone="utc" onTrace={() => {}} onRun={() => {}} />,
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      const hour = screen.container.querySelector("tbody th[scope=row]")!;
      expect(getComputedStyle(hour).position).toBe("sticky");
      expect(hour.textContent).toContain("10:20:30");
      const cells = screen.container.querySelectorAll("tbody td");
      // The level keeps its own cell, the message the room that is left.
      expect(cells).toHaveLength(2);
      expect(cells[0]!.textContent).toBe("error");
    },
  );
});
