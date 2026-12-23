import { describe, expect, it, vi } from "vitest";

import { formatFiles } from "./project";

// How many files oxfmt holds at once: it is native code outside our reach, so the test counts
// the calls it gets.
const calls = vi.hoisted(() => ({ running: 0, most: 0 }));

vi.mock("oxfmt", () => ({
  format: async (_path: string, content: string) => {
    calls.most = Math.max(calls.most, ++calls.running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    calls.running--;
    return { code: `${content};`, errors: [] };
  },
}));

const sources = (folder: string) =>
  Array.from({ length: 20 }, (_, index) => ({
    path: `${folder}/${index}.ts`,
    content: `const n = ${index}`,
  }));

describe("formatFiles under load", () => {
  it("formats four files at a time at most, across the calls made together", async () => {
    calls.most = 0;

    const [first, second] = await Promise.all([
      formatFiles(sources("a")),
      formatFiles(sources("b")),
    ]);

    expect(calls.most).toBe(4);
    expect(first).toEqual(sources("a").map((f) => ({ ...f, content: `${f.content};` })));
    expect(second).toEqual(sources("b").map((f) => ({ ...f, content: `${f.content};` })));
  });
});
