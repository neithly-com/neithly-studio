import { describe, expect, it } from "vitest";

import { countable, installDue, isMissingModule } from "#src/lib/editor/install-due";

describe("the errors of a module not found, while an install is due (H1)", () => {
  it("knows a module TypeScript cannot resolve", () => {
    expect(
      isMissingModule("Cannot find module 'drizzle-orm' or its corresponding type declarations."),
    ).toBe(true);
    expect(
      isMissingModule(
        "Cannot find module '@repo/workflow' or its corresponding type declarations.",
      ),
    ).toBe(true);
    // A file of the project is no install: a typo there stays counted.
    expect(isMissingModule("Cannot find module './tables/x'.")).toBe(false);
    expect(isMissingModule("Cannot find module '#src/events/paid.event'.")).toBe(false);
    expect(isMissingModule("Cannot find name 'drizzle'.")).toBe(false);
    expect(isMissingModule("Type 'string' is not assignable to type 'number'.")).toBe(false);
  });

  it("is due while the server waits for an install, or a draft changes the packages", () => {
    expect(installDue("not-installed", [])).toBe(true);
    expect(installDue("installing", [])).toBe(true);
    expect(installDue("install-failed", [])).toBe(true);
    expect(installDue("ready", [{ path: "apps/api/package.json", kind: "modified" }])).toBe(true);
    expect(installDue("ready", [{ path: "packages/money/package.json", kind: "created" }])).toBe(
      true,
    );
    expect(installDue("ready", [{ path: "pnpm-workspace.yaml", kind: "modified" }])).toBe(true);
  });

  it("is due while a job installs the branch, for a server started before it", () => {
    expect(installDue("ready", [], true)).toBe(true);
    expect(installDue("ready", [], false)).toBe(false);
  });

  it("is not due for a server that reads an installed branch, nor for other drafts", () => {
    expect(installDue("ready", [])).toBe(false);
    expect(installDue("ready", [{ path: "apps/api/src/app.ts", kind: "modified" }])).toBe(false);
    // A package.json given up or removed brings nothing to install.
    expect(installDue("ready", [{ path: "apps/api/package.json", kind: "deleted" }])).toBe(false);
    // Only a file of that name: not `my-package.json`.
    expect(installDue("ready", [{ path: "docs/my-package.json", kind: "created" }])).toBe(false);
  });

  it("keeps every other error, and a missing module once nothing is due", () => {
    const errors = [
      {
        line: 1,
        message: "Cannot find module '@repo/workflow' or its corresponding type declarations.",
      },
      { line: 2, message: "Type 'string' is not assignable to type 'number'." },
    ];
    expect(countable(errors, true)).toEqual([errors[1]]);
    expect(countable(errors, false)).toEqual(errors);
  });
});
