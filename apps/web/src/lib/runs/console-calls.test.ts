import { describe, expect, it } from "vitest";

import { isConsoleLine, isConsolePath } from "#src/lib/runs/console-calls";

describe("what the console asked of an API", () => {
  it.each(["/docs-json", "/docs-json?x=1", "/admin/v1", "/admin/v1/meta", "/admin/v1/test/runs"])(
    "is %s",
    (path) => {
      expect(isConsolePath(path)).toBe(true);
    },
  );

  it.each([
    "/orders",
    "/docs",
    "/docs-jsonp",
    "/admin",
    "/admin/users",
    "/admin/v10/x",
    "/x/admin/v1",
  ])("is not %s, which a project may serve", (path) => {
    expect(isConsolePath(path)).toBe(false);
  });

  it("knows its lines by their request alone", () => {
    expect(isConsoleLine('{"req":{"method":"GET","url":"/admin/v1/meta"}}')).toBe(true);
    expect(isConsoleLine('{"req":{"method":"GET","url":"/orders"}}')).toBe(false);
    expect(isConsoleLine('{"msg":"GET /admin/v1/meta"}')).toBe(false);
    expect(isConsoleLine('{"req":{"url":"/admin/v1/meta')).toBe(false);
    expect(isConsoleLine("null")).toBe(false);
  });
});
