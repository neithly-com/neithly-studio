import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>(["./**/*.tsx", "!./**/*.test.tsx"], {
  eager: true,
  query: "?raw",
  import: "default",
});

// A ring that turns with a bare `animate-spin` keeps turning for a person who asked for less
// motion. `Spinner` (ui/busy.tsx) is `motion-safe:`; a one-off must be too.
describe("turning rings under reduced motion", () => {
  it("has no `animate-spin` that is not behind `motion-safe:`", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const bare = Object.entries(sources)
      .filter(([, code]) => /(?<!motion-safe:)\banimate-spin(?![-\w])/.test(code))
      .map(([file]) => file);
    expect(bare).toEqual([]);
  });
});
