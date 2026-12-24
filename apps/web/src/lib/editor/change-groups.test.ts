import { describe, expect, it } from "vitest";

import { changeGroups } from "#src/lib/editor/change-groups";

const groups = (paths: string[]) =>
  changeGroups(paths.map((path) => ({ path }))).map(({ folder, files }) => [
    folder,
    files.map((file) => file.name),
  ]);

describe("the files of a commit by folder", () => {
  it("lists a folder below one that has files with it", () => {
    expect(
      groups(["apps/api/src/orders/blocks/send.ts", "apps/api/src/orders/orders.service.ts"]),
    ).toEqual([["apps/api/src/orders", ["send.ts", "orders.service.ts"]]]);
  });

  it("keeps apart folders none of which holds the other", () => {
    expect(groups(["b/x.ts", "a/y.ts"])).toEqual([
      ["a", ["y.ts"]],
      ["b", ["x.ts"]],
    ]);
  });

  it("takes no folder into the root", () => {
    expect(groups(["package.json", "apps/api/main.ts"])).toEqual([
      ["apps/api", ["main.ts"]],
      ["", ["package.json"]],
    ]);
  });

  it("says the folder under the group of two files of the same name", () => {
    expect(groups(["a/index.ts", "a/b/index.ts"])).toEqual([["a", ["index.ts", "b/index.ts"]]]);
  });
});
