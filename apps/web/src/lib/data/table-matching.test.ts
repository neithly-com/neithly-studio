import { describe, expect, it } from "vitest";

import { BASIC, GITHUB, need } from "#src/components/table-types/fixture";
import { createdMatching, linesOf, matchingOf } from "#src/lib/data/table-matching";

// The same name for two things of different kinds, by two extensions.
const lines = linesOf({
  type: "users",
  asked: [
    { extension: BASIC, columns: [need("level", "Niveau", "text")] },
    { extension: GITHUB, columns: [need("level", "Niveau", "number")] },
  ],
});
const created = [{ create: "level" }, { create: "level_2" }];

describe("the new columns offered for what is asked", () => {
  it("have a name each, in a table of the project as in a new one", () => {
    const { answers } = matchingOf({
      table: { name: "clients", columns: [] },
      lines,
      typed: undefined,
      targetOf: () => undefined,
      adds: true,
    });
    expect(Object.values(answers)).toEqual(created);
    expect(Object.values(createdMatching("clients", lines, []).answers)).toEqual(created);
  });
});
