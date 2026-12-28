// The names an update takes out are a table of the common base (#2398): the name is the head of its
// row and frozen, and the frame takes the keyboard when the page is narrower than the table.
import "../../../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { GoneNamesStep } from "#src/components/extensions/updates/gone-names";
import { showLanguage } from "#src/i18n/i18n";

type Update = ExtensionPreview["updates"][number];
const update: Update = {
  key: "acme--orders",
  name: "Orders",
  from: "1.0.0",
  to: "2.0.0",
  repository: "acme/orders",
  gone: [
    { kind: "table", table: null, name: "orders" },
    { kind: "route", table: null, name: "GET /shop/orders/with/a/very/long/path" },
  ],
  notes: [],
  silent: [],
};

afterEach(() => page.viewport(1280, 800));

describe("the names an update takes out", () => {
  it.each(["en", "fr"] as const)(
    "are rows headed by their name, in a frame of the keyboard (%s)",
    async (language) => {
      await showLanguage(language);
      await page.viewport(1024, 800);
      const screen = await render(
        <div style={{ width: 360 }}>
          <GoneNamesStep updates={[update]} />
        </div>,
      );
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const table = screen.container.querySelector("table");
      if (!table) throw new Error("no table");
      const heads = [...table.querySelectorAll("tbody th")];
      expect(heads).toHaveLength(2);
      for (const head of heads) {
        expect(head.getAttribute("scope")).toBe("row");
        expect(getComputedStyle(head).position).toBe("sticky");
      }
      // 16 rem and 16 rem: wider than 360 px, so the frame scrolls and is a stop of the keyboard.
      const frame = table.parentElement;
      expect(frame?.getAttribute("tabindex")).toBe("0");
      // Two regions, never the same name: the section, and the stop of its frame.
      const regions = screen.container.querySelectorAll("[role=region], section[aria-label]");
      const names = [...regions].map((each) => each.getAttribute("aria-label"));
      expect(new Set(names).size).toBe(names.length);
      expect(table.querySelectorAll("thead th")).toHaveLength(2);
      expect(
        table.querySelector("thead th:last-child")?.getBoundingClientRect().width,
      ).toBeGreaterThanOrEqual(16 * rem);
    },
  );
});
