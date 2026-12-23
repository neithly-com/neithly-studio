import { describe, expect, it } from "vitest";

import { renameStorage } from "#src/lib/rename-storage";

describe("what the browser kept before the rename to Neithly Studio", () => {
  it("moves to the new keys, keeps a newer value and leaves the rest", () => {
    sessionStorage.clear();
    const OLD_keys = ["nocode.preferences", "nocode:views:shop:orders", "nocode.tab"];
    for (const key of OLD_keys) sessionStorage.setItem(key, `value of ${key}`);
    sessionStorage.setItem("neithly-studio.tab", "newer");
    const OLD_lookalike = "nocodes";
    sessionStorage.setItem(OLD_lookalike, "not ours");

    renameStorage(sessionStorage);

    const after = Object.fromEntries(Object.entries(sessionStorage));
    expect(after).toEqual({
      "neithly-studio.preferences": `value of ${OLD_keys[0]}`,
      "neithly-studio:views:shop:orders": `value of ${OLD_keys[1]}`,
      "neithly-studio.tab": "newer",
      [OLD_lookalike]: "not ours",
    });
    sessionStorage.clear();
  });
});
