import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { boolean, data, declarationOf, integer, list, shape, string } from "./data";
import { DOCUMENT } from "./refs";

/** Written by hand in the extension Permissions (extensions PR 23). */
const written: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/permissions.document.json", import.meta.url), "utf8"),
);

it("the document of Permissions: its first content, its size limit and its sharing", () => {
  const place = data(
    "permissions",
    {
      version: integer(),
      adminBypass: boolean(),
      defaultRole: string(),
      tables: list(string()),
      roles: list(shape({ id: string(), name: string(), system: boolean() })),
    },
    {
      shared: true,
      maxBytes: 100000,
      initial: {
        version: 1,
        adminBypass: true,
        defaultRole: "r_user",
        roles: [
          { id: "r_admin", name: "Admin", system: true },
          { id: "r_user", name: "User" },
        ],
      },
    },
  );
  const document = place[DOCUMENT];
  expect(declarationOf(document)).toEqual(written);
});
