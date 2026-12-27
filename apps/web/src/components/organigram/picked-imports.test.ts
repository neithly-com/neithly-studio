import { afterEach, expect, it } from "vitest";

import {
  forgetPickedImports,
  pickImport,
  withPickedImports,
} from "#src/components/organigram/picked-imports";

afterEach(forgetPickedImports);

it("leaves an edit as it is when nothing was picked", () => {
  const edit = { kind: "condition", at: 3, value: { expression: "a > 1" } };
  expect(withPickedImports(edit)).toBe(edit);
});

it("puts the picked imports on each expression of an edit, however deep, and on nothing else", () => {
  pickImport({ name: "Client", module: "discord.js" });
  const edit = {
    kind: "field",
    at: 3,
    value: { expression: "Client.name" },
    list: [{ reference: "input.x" }, { expression: "Client.id" }],
    fixed: { fixed: "Client" },
  };
  const imports = [{ name: "Client", module: "discord.js" }];
  expect(withPickedImports(edit)).toEqual({
    ...edit,
    value: { expression: "Client.name", imports },
    list: [{ reference: "input.x" }, { expression: "Client.id", imports }],
  });
});

it("forgets the picks after one write", () => {
  pickImport({ name: "Client", module: "discord.js" });
  forgetPickedImports();
  const edit = { value: { expression: "Client" } };
  expect(withPickedImports(edit)).toBe(edit);
});
