import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { lackingCalls, missingPermissions, type Workflow } from "#scripts/workflow-permissions";

const workflows = join(import.meta.dirname, "..", ".github", "workflows");

describe("the permissions that a workflow gives the workflow it calls", () => {
  it("cover what every job of the called workflow asks for", () => {
    expect(lackingCalls(workflows)).toEqual([]);
  });
});

describe("missingPermissions", () => {
  const callee = parse(`
jobs:
  installers:
    permissions:
      contents: write
  branch:
    if: false
    permissions:
      contents: write
      actions: read
`) as Workflow;
  const caller = (permissions: string) =>
    parse(`
jobs:
  desktop:
    permissions:
${permissions}
    uses: ./.github/workflows/desktop.yml
`) as Workflow;

  it("names what the first release lacked: a scope a skipped job of the called workflow asks for", () => {
    expect(missingPermissions(caller("      contents: write"), "desktop", callee)).toEqual([
      "branch: actions: read",
    ]);
  });

  it("accepts a call that gives as much, or more", () => {
    expect(
      missingPermissions(caller("      contents: write\n      actions: read"), "desktop", callee),
    ).toEqual([]);
    expect(
      missingPermissions(caller("      contents: write\n      actions: write"), "desktop", callee),
    ).toEqual([]);
  });

  it("sees a level too low, as read for write", () => {
    expect(
      missingPermissions(caller("      contents: read\n      actions: read"), "desktop", callee),
    ).toEqual(["installers: contents: write", "branch: contents: write"]);
  });

  it("takes the permissions of the workflow when the job gives none, and leaves the default alone", () => {
    const inherited = parse(`
permissions:
  contents: write
jobs:
  desktop:
    uses: ./.github/workflows/desktop.yml
`) as Workflow;
    expect(missingPermissions(inherited, "desktop", callee)).toEqual(["branch: actions: read"]);
    const none = parse(
      "jobs:\n  desktop:\n    uses: ./.github/workflows/desktop.yml\n",
    ) as Workflow;
    expect(missingPermissions(none, "desktop", callee)).toEqual([]);
  });
});
