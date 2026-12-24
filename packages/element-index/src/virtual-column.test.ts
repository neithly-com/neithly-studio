import { describe, expect, it } from "vitest";

import { isVirtualExpression, virtualExpression, virtualSql } from "./virtual-column";

const COLUMNS = ["created_at", "shipped_at", "id"];

const sqlOf = (expression: string) => {
  const done = virtualSql(expression, COLUMNS, "t");
  if ("refused" in done) throw new Error(`refused ${done.refused}`);
  return done;
};

describe("the date functions of a computed column (#519)", () => {
  it("writes a year, a month and a day of a date", () => {
    expect(sqlOf("year(created_at)")).toMatchObject({
      sql: "date_part('year', ${t.created_at})",
      type: "number",
    });
    expect(sqlOf("month(created_at)").sql).toBe("date_part('month', ${t.created_at})");
    expect(sqlOf("day(created_at)").sql).toBe("date_part('day', ${t.created_at})");
  });

  it("writes the days from one date to another, and a date some days later", () => {
    expect(sqlOf("days_between(created_at, shipped_at)")).toMatchObject({
      sql: "((${t.shipped_at})::date - (${t.created_at})::date)",
      type: "number",
    });
    expect(sqlOf("add_days(created_at, 7)")).toMatchObject({
      sql: "(${t.created_at} + 7 * interval '1 day')",
      type: "string",
    });
  });

  it("reads them back as they were typed", () => {
    for (const expression of [
      "year(created_at)",
      "days_between(created_at, shipped_at)",
      "add_days(created_at, 7)",
      "year(created_at) * 12 + month(created_at)",
    ]) {
      const { sql } = sqlOf(expression);
      expect(virtualExpression(`\`${sql}\``, "t")).toBe(expression);
    }
  });

  it("refuses a call with the wrong number of arguments or no column", () => {
    expect(virtualSql("year(created_at, id)", COLUMNS, "t")).toEqual({ refused: "year" });
    expect(virtualSql("add_days(1, 2)", COLUMNS, "t")).toEqual({ refused: "add_days(1, 2)" });
  });

  it("takes them as the form's own when the code is read", () => {
    expect(isVirtualExpression("days_between(a, b)")).toBe(true);
    expect(isVirtualExpression("sum(a)")).toBe(false);
  });
});
