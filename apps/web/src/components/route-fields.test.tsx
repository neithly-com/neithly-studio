// The three tables of the documentation of a route (its parameters, its body, a response) are drawn
// on the common base with the same widths, so the same column is as wide in each of them (#2398).
import "../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { RouteDoc, type Route } from "#src/components/routes";
import { showLanguage } from "#src/i18n/i18n";

const place = { project: "p", environment: "e", projectId: "1", environmentId: "2" };
const shape = (names: string[]) => ({
  type: "object",
  required: names.slice(0, 1),
  properties: Object.fromEntries(
    names.map((name, at) => [
      name,
      { type: at % 2 === 0 ? "string" : "integer", description: `The ${name} of the thing` },
    ]),
  ),
});
// Names, types and notes of very different lengths: left to their content, each table sizes its own.
const route: Route = {
  method: "POST",
  path: "/orders/{id}",
  operationId: null,
  module: null,
  system: false,
  signedIn: false,
  summary: null,
  description: null,
  parameters: [
    { name: "id", in: "path", required: true, description: null, schema: { type: "string" } },
  ],
  body: { required: true, schema: shape(["customerReference", "quantity", "note"]) },
  responses: [{ status: "200", description: null, schema: shape(["x", "y"]) }],
};

afterEach(() => page.viewport(1280, 800));

describe("the tables of a route", () => {
  it.each(["en", "fr"] as const)(
    "give the same width to the same column at 1024 px (%s)",
    async (language) => {
      await showLanguage(language);
      await page.viewport(1024, 800);
      const screen = await render(
        <div style={{ width: 640 }}>
          <RouteDoc route={route} base={undefined} place={place} />
        </div>,
      );
      const tables = screen.container.querySelectorAll("table");
      expect(tables).toHaveLength(3);
      const widths = [...tables].map((table) =>
        [...table.querySelectorAll("thead th")].map((th) =>
          Math.round(th.getBoundingClientRect().width),
        ),
      );
      expect(widths.map((each) => each.length)).toEqual([3, 3, 3]);
      expect(widths[1]).toEqual(widths[0]);
      expect(widths[2]).toEqual(widths[0]);
    },
  );
});
