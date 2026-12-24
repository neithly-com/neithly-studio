import { describe, expect, it } from "vitest";

import { movedKey } from "#src/lib/key-places";

const was = "z.object({\n  field: z.string(),\n  field2: z.string(),\n  field3: z.string(),\n})";

describe("where a key is after other names were renamed (G18)", () => {
  it("finds the same key at its new offset", () => {
    const now = was.replace("field:", "species:").replace("field2:", "age:");
    const offset = was.indexOf("field3");
    expect(movedKey(was, now, "field3", offset)).toBe(now.indexOf("field3"));
  });

  it("is the offset itself when nothing moved", () => {
    expect(movedKey(was, was, "field2", was.indexOf("field2"))).toBe(was.indexOf("field2"));
  });

  it("keeps the Nth of a name written twice", () => {
    const twice = "a({ id: 1 }); b({ id: 2 })";
    const now = `renamed(); ${twice}`;
    expect(movedKey(twice, now, "id", twice.lastIndexOf("id"))).toBe(now.lastIndexOf("id"));
  });

  it("does not guess when the key is gone or the offset is not a key", () => {
    expect(movedKey(was, "z.object({})", "field3", was.indexOf("field3"))).toBeUndefined();
    expect(movedKey(was, was, "field3", 3)).toBeUndefined();
  });

  it("does not take a longer name for the key", () => {
    expect(movedKey("{ field2: 1 }", "{ field2: 1 }", "field", 2)).toBeUndefined();
  });
});
