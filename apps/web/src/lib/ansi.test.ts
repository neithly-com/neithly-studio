import { describe, expect, it } from "vitest";

import { ansiSegments, withoutAnsi } from "#src/lib/ansi";

// The details of a check read « [32m✓[39m » (first pass of the test of 2026-12-13).
describe("a text a command wrote, without the escapes of a terminal", () => {
  it("drops the colours, the moves of the cursor and the links, and keeps the text", () => {
    expect(withoutAnsi("\u001b[32m✓\u001b[39m 12 tests \u001b[1;31mfailed\u001b[0m")).toBe(
      "✓ 12 tests failed",
    );
    expect(withoutAnsi("50%\u001b[2K\u001b[1G100%")).toBe("50%100%");
    expect(withoutAnsi("\u001b]8;;https://example.com\u0007lien\u001b]8;;\u0007")).toBe("lien");
    expect(withoutAnsi("sans code [1] ni échappement")).toBe("sans code [1] ni échappement");
  });
});

describe("a text a command wrote, cut where its colours change (R63)", () => {
  it("gives each piece its colour, bold and dim, and drops the other escapes", () => {
    expect(
      ansiSegments("\u001b[32m✓\u001b[39m 12 tests \u001b[1;31mfailed\u001b[0m\u001b[2K"),
    ).toEqual([
      { text: "✓", style: { color: "green" } },
      { text: " 12 tests ", style: {} },
      { text: "failed", style: { color: "red", bold: true } },
    ]);
    expect(ansiSegments("\u001b[90mgris\u001b[22m")).toEqual([
      { text: "gris", style: { color: "gray" } },
    ]);
  });

  it("skips the arguments of an extended colour instead of reading them as codes", () => {
    expect(ansiSegments("\u001b[38;5;1mrouge\u001b[0m \u001b[38;2;1;2;3;31mbleu")).toEqual([
      { text: "rouge", style: {} },
      { text: " ", style: {} },
      { text: "bleu", style: { color: "red" } },
    ]);
  });

  it("returns a text with no escape whole", () => {
    expect(ansiSegments("plain [1] text")).toEqual([{ text: "plain [1] text", style: {} }]);
    expect(ansiSegments("")).toEqual([]);
  });
});
