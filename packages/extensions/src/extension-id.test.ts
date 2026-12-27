import { describe, expect, it } from "vitest";

import { extensionSchema } from "./extension";
import { idOfKey, isExtensionId, keyOfId } from "./extension-id";
import { misplacedNames, sharedImports } from "./sharing/imports";
import { withSharedImports } from "./sharing/links";

describe("the id of an extension", () => {
  it.each([
    ["neithly-com/mail", true],
    ["Ada/notes-2", true],
    ["ada/two--dashes", false],
    ["ada/2fa", false],
    ["ada/end-", false],
    ["ada/Mail", false],
    ["mail", false],
  ])("%s is one: %s, for the manifest, an import and a command", (id, isOne) => {
    expect(isExtensionId(id)).toBe(isOne);
    const { error } = extensionSchema.safeParse({ manifest: 2, kind: "module", id });
    expect(error?.issues.some(({ path }) => path[0] === "id")).toBe(!isOne);
    const code = `import { a } from "#extensions/${id}";`;
    expect(sharedImports(code).map((each) => each.id)).toEqual(isOne ? [id] : []);
    expect(misplacedNames(code)).toEqual(isOne ? [] : [`#extensions/${id}`]);
  });

  it("leads to the package of the extension, whose folder has its owner in lowercase", () => {
    expect(keyOfId("Ada/notes")).toBe("ada--notes");
    expect(idOfKey("ada---notes")).toBe("ada-/notes");
    const installed = withSharedImports("a.ts", `import { a } from "#extensions/Ada/notes";\n`);
    expect(installed).toBe(`import { a } from "@repo/ada--notes/public";\n`);
    expect(sharedImports(installed).map((each) => each.id)).toEqual(["ada/notes"]);
  });
});
