import { describe, expect, it } from "vitest";

import { spreadEntries } from "./code-text";

describe("an object or a list spread one entry a line (#524)", () => {
  it("writes each entry of an object on its own line", () => {
    expect(spreadEntries("{ id: ligne.id, cout: input.heures * jardinier.taux_horaire }")).toBe(
      "{\n  id: ligne.id,\n  cout: input.heures * jardinier.taux_horaire,\n}",
    );
    expect(spreadEntries("[a, b]")).toBe("[\n  a,\n  b,\n]");
  });

  it("keeps what is nested, in strings or in calls, on its entry", () => {
    expect(spreadEntries('{ a: f(x, y), b: { c: 1, d: 2 }, e: "x, y" }')).toBe(
      '{\n  a: f(x, y),\n  b: { c: 1, d: 2 },\n  e: "x, y",\n}',
    );
  });

  it("leaves anything else as it is: one entry, no object, several lines, brackets that do not close", () => {
    for (const code of [
      "{ id: row.id }",
      "{}",
      "input.total * 2",
      "{\n  a: 1,\n  b: 2,\n}",
      "{ a: 1 } && { b: 2 }",
      "{ a: 1, b: 2 } || { c, d }",
      "{ a: (1, b: 2 }",
    ]) {
      expect(spreadEntries(code)).toBe(code);
    }
  });
});
