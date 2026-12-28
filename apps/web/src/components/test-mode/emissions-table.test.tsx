// The emissions of the test dock on the common table base (#2398, table 37). Written from the approved
// mockup (sheet 37): the dock scrolls as it always did, the latest emission on top, the time frozen
// at the left, the payload taking the room that is left and cut only when the table overflows, a
// long event name cut on one line with its whole name in its title.
import "../../styles.css";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import type { TestEmissionsEmissionsItem as Emission } from "#src/api/generated/api.schemas";
import { EmissionsTable } from "#src/components/test-mode/emissions-table";
import { showLanguage } from "#src/i18n/i18n";

const EVENT_61 = "payment.provider.notification.received.for.a.very.long.o-ab12";
const BIG = { id: "evt_1", note: "x".repeat(320), customer: { email: "client@example.com" } };

const emission = (seq: number, event: string, payload: unknown): Emission => ({
  id: `0198f0b2-0000-7000-8000-00000000000${seq}`,
  seq,
  event,
  payload,
  sourceRunId: null,
  sourceStepKey: null,
  createdAt: `2026-11-10T11:00:0${seq}.000Z`,
  dispatchedAt: `2026-11-10T11:00:0${seq}.000Z`,
});

const emissions = [
  emission(1, "order.created", { id: "evt_0" }),
  emission(2, EVENT_61, { id: "evt_1" }),
  emission(3, "invoice.sent", BIG),
];

const paint = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
const frameOf = (container: Element) =>
  container.querySelector<HTMLElement>("div[class*='overflow-']");
const rows = (container: Element) => [...container.querySelectorAll("tbody tr")];

beforeEach(() => showLanguage("en"));
afterEach(() => page.viewport(1280, 800));

describe("the emissions of the test dock", () => {
  it("is a named table, the latest emission on top, the time as the head of each row", async () => {
    const { container } = await render(
      <EmissionsTable emissions={emissions} sent={new Set([emissions[0]?.id ?? ""])} />,
    );
    await expect.element(page.getByRole("table", { name: "Emissions" })).toBeVisible();
    const names = rows(container).map((row) => row.querySelectorAll("td")[1]?.textContent);
    expect(names).toEqual(["invoice.sent", EVENT_61, "order.created"]);
    expect(
      ["Time", "Direction", "Event", "Payload"].map(
        (title) => page.getByRole("columnheader", { name: title }).elements().length,
      ),
    ).toEqual([1, 1, 1, 1]);
    expect(page.getByRole("rowheader").elements()).toHaveLength(3);
    // The order of the columns: time, direction, event, payload.
    const titles = [...container.querySelectorAll("thead th")].map((each) => each.textContent);
    expect(titles).toEqual(["Time", "Direction", "Event", "Payload"]);
    await expect.element(page.getByText("sent by you")).toBeVisible();
  });

  it("keeps the time in view when it scrolls sideways at 390 px", async () => {
    await page.viewport(390, 800);
    const { container } = await render(
      <div style={{ width: 366 }}>
        <EmissionsTable emissions={emissions} sent={new Set()} />
      </div>,
    );
    const frame = frameOf(container);
    expect(frame?.scrollWidth).toBeGreaterThan((frame?.clientWidth ?? 0) + 100);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const times = page.getByRole("rowheader").elements();
    const corner = page.getByRole("columnheader", { name: "Time" }).element();
    const before = [...times, corner].map((each) => each.getBoundingClientRect().left);
    if (frame) frame.scrollLeft = frame.scrollWidth;
    await paint();
    expect([...times, corner].map((each) => each.getBoundingClientRect().left)).toEqual(before);
    // The payload keeps 16 rem at least (240 px with the 15 px rem of the console).
    const payload = container.querySelector("tbody td:last-child");
    expect(payload?.getBoundingClientRect().width).toBeGreaterThanOrEqual(239);
  });

  it("gives the payload the whole room that is left at 1366 px, with no ceiling", async () => {
    await page.viewport(1366, 800);
    const { container } = await render(
      <div style={{ width: 1334 }}>
        <EmissionsTable emissions={emissions} sent={new Set()} />
      </div>,
    );
    await paint();
    const frame = frameOf(container);
    expect(frame?.scrollWidth).toBeLessThanOrEqual((frame?.clientWidth ?? 0) + 1);
    const table = container.querySelector("table")?.getBoundingClientRect();
    for (const row of rows(container)) {
      const cells = [...row.children].map((each) => each.getBoundingClientRect());
      const payload = cells[3];
      expect(payload?.right).toBeCloseTo(table?.right ?? 0, 0);
      // Time, direction and event take their own width: the payload has all the rest, past 700 px.
      expect(payload?.width).toBeGreaterThan(700);
      expect(payload?.left).toBeCloseTo(cells[2]?.right ?? 0, 0);
      // The text itself has the room, not only its cell: a ceiling on the text would cut it short.
      const text = row.querySelector("td:last-child span")?.getBoundingClientRect();
      expect(text?.width).toBeGreaterThan(700 - 24);
    }
  });

  it("cuts a payload longer than the room on one line, whole in its title", async () => {
    await page.viewport(1366, 800);
    const { container } = await render(
      <div style={{ width: 1334 }}>
        <EmissionsTable emissions={emissions} sent={new Set()} />
      </div>,
    );
    const cell = container.querySelector("tbody tr td:last-child span");
    expect(cell?.getAttribute("title")).toBe(JSON.stringify(BIG));
    expect((cell?.scrollWidth ?? 0) > (cell?.clientWidth ?? 0)).toBe(true);
    const frame = frameOf(container);
    expect(frame?.scrollWidth).toBeLessThanOrEqual((frame?.clientWidth ?? 0) + 1);
  });

  it("cuts an event name of 61 characters on one line, whole in its title", async () => {
    expect(EVENT_61).toHaveLength(61);
    const { container } = await render(
      <div style={{ width: 1000 }}>
        <EmissionsTable emissions={emissions} sent={new Set()} />
      </div>,
    );
    const name = container.querySelector(`[title="${EVENT_61}"]`);
    expect(name?.textContent).toBe(EVENT_61);
    expect((name?.scrollWidth ?? 0) > (name?.clientWidth ?? 0)).toBe(true);
    // 11 rem of the console, 15 px each, the padding of the cell not counted.
    expect(name?.getBoundingClientRect().width).toBeLessThanOrEqual(165);
    // The last row has no bottom line: the two first are compared.
    const [latest, long] = rows(container).map((row) => row.getBoundingClientRect().height);
    expect(long).toBe(latest);
  });
});
