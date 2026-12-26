import { describe, expect, it } from "vitest";

import { indexProject, moveRouteBefore } from "./index";

const PATH = "apps/api/src/orders/orders.controller.ts";
const controller = (methods: string) => `import { Controller, Get } from "@nestjs/common";

@Controller("orders")
export class OrdersController {
${methods}
}
`;
const method = (decorator: string, name: string, comment = "") =>
  `${comment}  ${decorator}\n  async ${name}() {\n    return null;\n  }\n`;

const captured = (text: string) =>
  indexProject([{ path: PATH, text }]).problems.filter(
    (problem) => problem.code === "route-captured",
  );

describe("moveRouteBefore", () => {
  it("declares the route right before the one that takes its requests, and the problem goes", () => {
    const text = controller(
      [
        method('@Get(":id")', "one"),
        method('@Get("new")', "form", "  /** The form. */\n"),
        method('@Get("all")', "list"),
      ].join("\n"),
    );
    expect(captured(text).map((problem) => problem.message)).toHaveLength(2);

    const moved = moveRouteBefore({
      path: PATH,
      text,
      route: "GET /orders/new",
      before: "GET /orders/:id",
    });
    const after = controller(
      [
        method('@Get("new")', "form", "  /** The form. */\n"),
        method('@Get(":id")', "one"),
        method('@Get("all")', "list"),
      ].join("\n"),
    );
    expect(moved).toEqual({ text: after });
    // Only « new » is mended: « all » is taken by « :id » all the same.
    expect(captured(after).map((problem) => problem.message)).toHaveLength(1);
  });

  it("keeps the spacing when the route moved is the last method of the class", () => {
    const text = controller(
      [method('@Get(":id")', "one"), method('@Get("new")', "form")].join("\n"),
    );
    expect(
      moveRouteBefore({ path: PATH, text, route: "GET /orders/new", before: "GET /orders/:id" }),
    ).toEqual({
      text: controller([method('@Get("new")', "form"), method('@Get(":id")', "one")].join("\n")),
    });
  });

  it("refuses a route already first, or one that is no longer there", () => {
    const text = controller(
      [method('@Get("new")', "form"), method('@Get(":id")', "one")].join("\n"),
    );
    expect(
      moveRouteBefore({ path: PATH, text, route: "GET /orders/new", before: "GET /orders/:id" }),
    ).toEqual({ refused: "GET /orders/new already comes before GET /orders/:id." });
    expect(
      moveRouteBefore({ path: PATH, text, route: "GET /orders/gone", before: "GET /orders/:id" }),
    ).toEqual({ refused: "GET /orders/gone or GET /orders/:id is not in this file anymore." });
  });
});
