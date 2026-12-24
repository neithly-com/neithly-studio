import { readFileSync } from "node:fs";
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

describe("a release run by hand", () => {
  type Called = { jobs: Record<string, { if?: string }> };
  const read = (file: string) => parse(readFileSync(join(workflows, file), "utf8")) as Called;

  // `image.yml` and `desktop.yml` see the context of the workflow that calls them: in a run by hand
  // of Release, `github.event_name` is `workflow_dispatch` and the ref is `main`. A job that skips
  // itself for a run by hand must say that a call with a tag is not one, or the release is made with
  // no image and the run looks green.
  it.each(["image.yml", "desktop.yml"])("publishes what %s makes for a tag", (file) => {
    const skipping = Object.entries(read(file).jobs).filter(([, job]) =>
      job.if?.includes("workflow_dispatch"),
    );
    for (const [name, job] of skipping) {
      expect(job.if, `${file}: ${name}`).toContain("inputs.tag");
    }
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
