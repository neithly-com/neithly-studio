import { describe, expect, it } from "vitest";

import { MAX_DRAFT_BYTES, overlayDrafts } from "./overlay-drafts";

const files = [
  { path: "a.workflow.ts", text: "a" },
  { path: "b.workflow.ts", text: "b" },
];

describe("overlayDrafts", () => {
  it("replaces a file, adds a new one and removes a deleted one", () => {
    const result = overlayDrafts(files, [
      { path: "a.workflow.ts", text: "a2" },
      { path: "c.workflow.ts", text: "c" },
      { path: "b.workflow.ts", text: null },
    ]);
    expect(Object.fromEntries(result.map((file) => [file.path, file.text]))).toEqual({
      "a.workflow.ts": "a2",
      "c.workflow.ts": "c",
    });
  });

  it("changes nothing with no draft", () => {
    expect(overlayDrafts(files, [])).toEqual(files);
  });

  it("leaves out a draft of a file the index does not read", () => {
    expect(overlayDrafts(files, [{ path: "notes.md", text: "x" }])).toEqual(files);
  });

  it("leaves a draft that is too large as the commit has it", () => {
    const large = "x".repeat(MAX_DRAFT_BYTES + 1);
    expect(overlayDrafts(files, [{ path: "a.workflow.ts", text: large }])).toEqual(files);
  });
});
