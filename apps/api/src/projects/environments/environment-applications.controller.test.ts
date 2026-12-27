import { Logger, NotFoundException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EnvironmentApplicationsController } from "#src/projects/environments/environment-applications.controller";
import { KeyForAnotherAddress, KeyUnreadable } from "#src/projects/repository/key-vault";

const params = { projectId: "p", environmentId: "e", applicationId: "a" };

/** The controller over one API whose key is read by `target`, and what its page was asked with. */
function controller(target: () => Promise<{ key: string }>) {
  const asked: unknown[] = [];
  const deployed = { applicationId: "a", type: "api", url: "https://api.test", dev: false, target };
  const projects = { deployed: () => Promise.resolve([deployed]) };
  const admin = {
    openApi: (_url: string, options: unknown) => {
      asked.push(options);
      return Promise.resolve({ openapi: "3.1.0", paths: {} });
    },
  };
  const answer = { setHeader: () => undefined };
  const instance = new EnvironmentApplicationsController(
    projects as never,
    admin as never,
    {} as never,
  );
  return { asked, read: () => instance.readApplicationDocumentation(params, answer) };
}

describe("the key an API's documentation is asked with", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends the key kept, and logs nothing", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { asked, read } = controller(() => Promise.resolve({ key: "kept-key" }));
    await read();
    expect(asked).toEqual([{ dev: false, key: "kept-key" }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("asks without a key, and says nothing, when none is kept or it is sealed for another address", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    for (const refusal of [new NotFoundException(), new KeyForAnotherAddress("elsewhere")]) {
      const { asked, read } = controller(() => Promise.reject(refusal));
      await read();
      expect(asked).toEqual([{ dev: false }]);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("asks without a key, and logs why but never the key, when it no longer opens", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { asked, read } = controller(() =>
      Promise.reject(
        new KeyUnreadable("The key of deployment d does not open for https://api.test"),
      ),
    );
    await read();
    expect(asked).toEqual([{ dev: false }]);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain("does not open");
  });
});
