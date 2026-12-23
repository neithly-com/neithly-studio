import { describe, expect, it } from "vitest";

import { mergeAncestor } from "#src/lib/editor/merge-ancestor";

const original = "a\nb\nc\n";

describe("the text a merge of two drafts starts from", () => {
  it("is this draft when the other was written over it", () => {
    const mine = "a\nmine\nc\n";
    expect(mergeAncestor(original, mine, "a\nmine\nc\ntheirs\n")).toBe(mine);
  });

  it("is the committed file when the other lacks a line added here", () => {
    expect(mergeAncestor(original, "a\nb\nc\nmine\n", "theirs\na\nb\nc\n")).toBe(original);
  });

  it("is the committed file when the other still has a line removed here", () => {
    expect(mergeAncestor(original, "a\nc\n", "a\nb\nc\ntheirs\n")).toBe(original);
  });

  it("is the committed file when a line moved here is where it was in the other", () => {
    const committed = "start()\nlog()\nsave()\n";
    const mine = "start()\nsave()\nlog()\n";
    expect(mergeAncestor(committed, mine, `// note\n${committed}`)).toBe(committed);
  });

  it("counts a line that is there several times", () => {
    expect(mergeAncestor("}\n", "}\n}\n", "}\ntheirs\n")).toBe("}\n");
  });

  it("is this draft when nothing was changed here", () => {
    expect(mergeAncestor(original, original, "theirs\n")).toBe(original);
  });
});
