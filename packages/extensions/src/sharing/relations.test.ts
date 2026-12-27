import { expect, it } from "vitest";

import { versionInRange } from "../versions";
import { relationsIn } from "./relations";

it.each([
  ["1.2.0", "^1.2.0"],
  ["2.0.0-beta.1", "2.0.0-beta.1"],
])("asks for %s, the version written against, by a range that takes it", (version, range) => {
  const imported = new Map([["ada/mail", { optional: false }]]);
  const { requires } = relationsIn(imported, {}, { "ada/mail": version });
  expect(requires).toEqual([{ extension: "ada/mail", range }]);
  expect(versionInRange(version, range)).toBe(true);
});
