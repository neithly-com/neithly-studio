import { describe, expect, it, vi } from "vitest";

import { PackagesController } from "#src/projects/packages/packages.controller";
import type { PackagesService } from "#src/projects/packages/packages.service";

describe("who is an admin for a package change", () => {
  const body = { branch: "main", action: "add", name: "necord", target: "apps/bot" } as never;
  const ask = (account: { role: string } | undefined) => {
    const change = vi.fn().mockResolvedValue({ drafts: [], installed: true });
    const controller = new PackagesController({ change } as unknown as PackagesService);
    void controller.changePackage({ projectId: "p" } as never, body, { account } as never);
    return change.mock.calls[0]?.[2];
  };

  it("takes an admin account for an admin", () => {
    expect(ask({ role: "admin" })).toEqual({ admin: true });
  });

  it("takes a developer, and a request with no account, for no admin", () => {
    expect(ask({ role: "developer" })).toEqual({ admin: false });
    expect(ask(undefined)).toEqual({ admin: false });
  });
});
