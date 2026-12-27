import { expect, it } from "vitest";

import { Kept } from "./kept";

it("keeps an answer, an absence included, until its room is taken by later ones", () => {
  const kept = new Kept<string | undefined>(1000);
  expect(kept.get("a")).toBeUndefined();
  kept.keep("a", "text", 4);
  kept.keep("b", undefined, 0);
  expect(kept.get("a")?.value).toBe("text");
  expect(kept.get("b")).toMatchObject({ value: undefined });

  // Asked again, `a` stays when the first ones leave.
  const names = Array.from({ length: 150 }, (_, index) => `file-${index + 100}`);
  for (const name of names) {
    kept.get("a");
    kept.keep(name, "", 0);
  }
  expect(kept.get("a")?.value).toBe("text");
  expect(kept.get("b")).toBeUndefined();
  expect(kept.get(names[0]!)).toBeUndefined();
  expect(kept.get(names.at(-1)!)).toBeDefined();
});

it("leaves out what would push out the others, and counts a key kept twice once", () => {
  const kept = new Kept<string>(1000);
  kept.keep("long", "x".repeat(50), 50);
  expect(kept.get("long")).toBeUndefined();
  kept.keep("a", "1", 1);
  for (let time = 0; time < 1000; time += 1) kept.keep("b", "2", 1);
  expect(kept.get("a")?.value).toBe("1");
});
