import { describe, expect, it } from "vitest";

import { marked, searchGuide, snippetOf } from "#src/components/guide/guide-search";

describe("the search of the guide (R13)", () => {
  it("finds nothing for no word, or a word no page holds", () => {
    expect(searchGuide("   ", "en")).toEqual([]);
    expect(searchGuide("xyzzy", "en")).toEqual([]);
  });

  it("finds without case nor accents, in the language shown", () => {
    expect(searchGuide("EVENEMENT", "fr").length).toBeGreaterThan(0);
    expect(searchGuide("événement", "en")).toEqual([]);
  });

  it("asks for every word, and lists the sections whose heading holds them first", () => {
    const [first] = searchGuide("merge branches", "en");

    expect(first?.title.toLowerCase()).toContain("branches");
    expect(searchGuide("merge xyzzy", "en")).toEqual([]);
  });

  it("marks each word found, its accents kept", () => {
    expect(marked("Un Événement, un run", "evene run")).toEqual([
      "Un ",
      "Événe",
      "ment, un ",
      "run",
      "",
    ]);
  });

  it("shows the text around what is found", () => {
    const text = `${"word ".repeat(40)}needle ${"after ".repeat(40)}`;

    expect(snippetOf(text, "needle")).toMatch(/^….*needle.*…$/);
    expect(snippetOf("short", "needle")).toBe("short");
  });
});
