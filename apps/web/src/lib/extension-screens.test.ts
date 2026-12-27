import { describe, expect, it } from "vitest";

import { filling, readAt, validScreens, writeAt } from "./extension-screens";

const screen = (extension: string, at: string, rank?: number) => ({
  extension,
  screen: { ui: 1, id: "x", title: "X", at, body: [], ...(rank === undefined ? {} : { rank }) },
});
const read = (...screens: ReturnType<typeof screen>[]) => ({
  branch: "dev",
  screens,
  hidden: [],
  problems: [],
  locales: [],
  documents: [],
  stale: false,
});

describe("validScreens", () => {
  it("orders by rank, then by extension, and drops what the vocabulary does not know", () => {
    const all = validScreens(
      read(
        screen("b", "ui.project-page@1"),
        screen("a", "ui.project-page@1"),
        screen("z", "ui.project-page@1", 10),
        { extension: "bad", screen: { ui: 9 } } as never,
      ),
    );
    expect(all.map((each) => each.extension)).toEqual(["z", "a", "b"]);
  });
});

describe("filling", () => {
  const all = validScreens(read(screen("a", "p#tabs.tab@1"), screen("b", "p#tabs.tab@1")));
  it("gives every contribution of a slot, or only the first of a single one", () => {
    expect(filling(all, "p#tabs.tab@1", "multiple")).toHaveLength(2);
    expect(filling(all, "p#tabs.tab@1", "single")).toHaveLength(1);
    expect(filling(all, "p#other.tab@1", "multiple")).toEqual([]);
  });
});

describe("a path in a document", () => {
  it("reads and writes without touching the original", () => {
    const original = { rules: [{ read: true }] };
    const next = writeAt(original, "rules.0.read", false);
    expect(readAt(next, "rules.0.read")).toBe(false);
    expect(readAt(original, "rules.0.read")).toBe(true);
  });

  it("makes the parts that are missing", () => {
    expect(writeAt(undefined, "a.b", 1)).toEqual({ a: { b: 1 } });
  });

  it("never reaches the prototype", () => {
    expect(() => writeAt({}, "__proto__.polluted", true)).toThrow("not allowed");
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(readAt({}, "constructor")).toBeUndefined();
  });
});
