import { describe, expect, it } from "vitest";

import { documentProblem, isSafeDocumentPath, readScreens, sayIn } from "./screens";

const valid = {
  ui: 1,
  id: "permissions",
  title: "Permissions",
  at: "ui.project-page@1",
  body: [
    { type: "heading", text: "Rights" },
    { type: "slot", at: "permissions#tabs.tab@1" },
  ],
};

describe("readScreens", () => {
  it("reads a valid screen and fills the defaults", () => {
    const { screens, problems } = readScreens({ "p.screen.json": JSON.stringify(valid) });
    expect(problems).toEqual([]);
    expect(screens[0]?.rank).toBe(50);
  });

  it("reports a file that is not JSON, and keeps reading the others", () => {
    const { screens, problems } = readScreens({
      "bad.screen.json": "{",
      "p.screen.json": JSON.stringify(valid),
    });
    expect(problems).toEqual([{ file: "bad.screen.json", message: "Not valid JSON" }]);
    expect(screens).toHaveLength(1);
  });

  it("refuses a component outside the vocabulary", () => {
    const { screens, problems } = readScreens({
      "p.screen.json": JSON.stringify({ ...valid, body: [{ type: "script", code: "alert(1)" }] }),
    });
    expect(screens).toEqual([]);
    expect(problems).toHaveLength(1);
  });

  it("refuses a newer vocabulary than the console knows", () => {
    expect(
      readScreens({ "p.screen.json": JSON.stringify({ ...valid, ui: 2 }) }).problems,
    ).toHaveLength(1);
  });

  it("refuses a slot id that is not versioned", () => {
    const body = [{ type: "slot", at: "permissions#tabs.tab" }];
    expect(
      readScreens({ "p.screen.json": JSON.stringify({ ...valid, body }) }).problems,
    ).toHaveLength(1);
  });
});

describe("isSafeDocumentPath", () => {
  it.each(["rules.0.read", "a-b.c_d"])("accepts %s", (path) => {
    expect(isSafeDocumentPath(path)).toBe(true);
  });
  it.each(["", "..", "a..b", "a/b", "a b", "a.b.c.d.e.f.g.h.i"])("refuses %j", (path) => {
    expect(isSafeDocumentPath(path)).toBe(false);
  });
});

describe("sayIn", () => {
  it("takes the language asked, then English, then the first given", () => {
    expect(sayIn("fr", { en: "Rights", fr: "Droits" })).toBe("Droits");
    expect(sayIn("de", { en: "Rights", fr: "Droits" })).toBe("Rights");
    expect(sayIn("de", { fr: "Droits" })).toBe("Droits");
    expect(sayIn("fr", "Rights")).toBe("Rights");
  });
});

describe("documentProblem", () => {
  it("accepts plain JSON", () => {
    expect(documentProblem({ rules: [{ read: true }], name: "x" })).toBeUndefined();
  });
  it("refuses a key that reaches a prototype, at any depth", () => {
    expect(documentProblem(JSON.parse('{"a":{"__proto__":{"x":1}}}'))).toMatch(/not allowed/);
  });
  it("refuses a document that is too deep or too large", () => {
    let deep: unknown = 1;
    for (let i = 0; i < 12; i++) deep = { a: deep };
    expect(documentProblem(deep)).toBe("Too deep");
    expect(documentProblem({ text: "x".repeat(100_001) })).toBe("Too large");
  });
  it("refuses what is not JSON", () => {
    expect(documentProblem(undefined)).toBe("Not JSON");
  });
});
