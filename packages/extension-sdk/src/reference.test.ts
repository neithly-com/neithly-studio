import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import * as sdk from "./index";
import * as testing from "./testing";

// The Reference of the user guide is written by hand: this says when a function of the SDK was not
// written there.

const root = join(import.meta.dirname, "../../..");

describe.each(["docs/user/reference", "docs/user/fr/reference"])("%s", (folder) => {
  const page = readFileSync(join(root, folder, "extensions.md"), "utf8");

  it("says every function of the SDK", () => {
    const names = [...Object.keys(sdk), "callRoute", "callHook", "authenticate"];
    expect(Object.keys(testing)).toEqual(expect.arrayContaining(["callRoute", "callHook"]));
    expect(names.filter((name) => !page.includes(name))).toEqual([]);
  });
});
