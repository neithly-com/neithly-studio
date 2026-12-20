import { describe, expect, it } from "vitest";

import { hashesOf, unused } from "#scripts/turbo-cache";

describe("unused", () => {
  it("keeps every file of the entries a run used, and only those", () => {
    const entries = [
      "6099bb543c89bced.tar.zst",
      "6099bb543c89bced-meta.json",
      "6099bb543c89bced-manifest.json",
      "497e2fc73a36b630.tar.zst",
      "497e2fc73a36b630-meta.json",
    ];
    expect(unused(entries, new Set(["6099bb543c89bced"]))).toEqual([
      "497e2fc73a36b630.tar.zst",
      "497e2fc73a36b630-meta.json",
    ]);
  });

  it("removes everything when no run used the cache", () => {
    expect(unused(["a1.tar.zst", "a1-meta.json"], new Set())).toEqual([
      "a1.tar.zst",
      "a1-meta.json",
    ]);
  });
});

describe("hashesOf", () => {
  it("reads the hash of each task of a run summary, hit or miss", () => {
    const summary = JSON.stringify({
      tasks: [
        { taskId: "@repo/words#lint", hash: "497e2fc73a36b630", cache: { status: "MISS" } },
        { taskId: "@repo/web#test", hash: "6099bb543c89bced", cache: { status: "HIT" } },
      ],
    });
    expect(hashesOf(summary)).toEqual(["497e2fc73a36b630", "6099bb543c89bced"]);
  });
});
