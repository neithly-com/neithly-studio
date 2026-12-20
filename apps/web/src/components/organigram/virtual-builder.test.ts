import { describe, expect, it } from "vitest";

import { builtDate, builtExpression } from "#src/components/organigram/virtual-builder";

const column = (value: string) => ({ kind: "column" as const, value });
const fixed = (value: string) => ({ kind: "fixed" as const, value });

describe("the builder of a computed column", () => {
  it("joins columns and texts", () => {
    expect(builtExpression("concat", [column("first"), fixed(" "), column("last")], [])).toBe(
      "first || ' ' || last",
    );
  });

  it("chains columns and numbers with their operators", () => {
    expect(
      builtExpression("calc", [column("price"), column("qty"), fixed("1.2")], ["*", "+"]),
    ).toBe("price * qty + 1.2");
  });

  it("gives nothing for what cannot be written", () => {
    expect(builtExpression("concat", [column("a")], [])).toBeUndefined();
    expect(builtExpression("concat", [column("a"), fixed("it's")], [])).toBeUndefined();
    expect(builtExpression("calc", [column("a"), fixed("x")], ["+"])).toBeUndefined();
    expect(builtExpression("calc", [column("a"), column("")], ["+"])).toBeUndefined();
  });
});

describe("the date kinds of the builder", () => {
  it("writes a part of a date, the days between two, and a date later", () => {
    expect(builtDate("year", [column("created_at")])).toBe("year(created_at)");
    expect(builtDate("days_between", [column("a"), column("b")])).toBe("days_between(a, b)");
    expect(builtDate("add_days", [column("a"), fixed("7")])).toBe("add_days(a, 7)");
  });

  it("gives nothing while a piece is missing or the days are no number", () => {
    expect(builtDate("add_days", [column("a"), fixed("x")])).toBeUndefined();
    expect(builtDate("days_between", [column("a"), fixed("1")])).toBeUndefined();
    expect(builtDate("year", [column("")])).toBeUndefined();
  });
});
