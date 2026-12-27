import { expect, it } from "vitest";

import { previewRemovalSchema, removeProjectExtensionSchema } from "./extensions";

it("asks for the name of the module to delete its tables, not to say what that would do", () => {
  const body = { branch: "dev", deleteTables: true };
  expect(previewRemovalSchema.safeParse(body).success).toBe(true);
  expect(removeProjectExtensionSchema.safeParse(body).error?.issues).toMatchObject([
    { path: ["confirm"] },
  ]);
  expect(removeProjectExtensionSchema.safeParse({ ...body, confirm: "acme--a" }).success).toBe(
    true,
  );
});
