import { describe, expect, it } from "vitest";

import { builtExpression } from "#src/components/organigram/virtual-builder";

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
