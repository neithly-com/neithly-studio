import { expect, it, vi } from "vitest";

import { DevVariablesService } from "#src/projects/dev/dev-variables.service";

it("logs a lock of the extensions that does not parse, not a project without one", () => {
  const extensions = { read: () => ({ extensions: [] }) };
  const service = new DevVariablesService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    extensions as never,
  );
  const warn = vi.spyOn(service["logger"], "warn").mockImplementation(() => {});
  expect(service["generated"](null)).toEqual(new Set());
  expect(warn).not.toHaveBeenCalled();
  expect(service["generated"]("{")).toEqual(new Set());
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("The lock of the extensions"));
});
