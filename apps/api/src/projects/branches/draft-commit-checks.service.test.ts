import { describe, expect, it } from "vitest";

import { DraftCommitChecks } from "#src/projects/branches/draft-commit-checks.service";

const LOCK = "neithly-studio.extensions.json";
const LIST = "apps/api/src/extensions.ts";
const RUNTIME = "packages/extension-sdk/src/route/run-route.ts";

const lockWith = (overrides: object) =>
  JSON.stringify({
    version: 1,
    extensions: {
      "alice--hello": {
        id: "alice/hello",
        version: "1.0.0",
        settings: {},
        plan: "default",
        apps: ["api"],
        source: { repository: "alice/extensions", folder: "hello", commit: "c".repeat(40) },
        files: [],
        tables: [],
        env: [],
        routes: [{ method: "GET", path: "/hello", file: "src/hello.route.ts" }],
        providers: [],
        nodes: [],
        overrides,
      },
    },
  });

/** The checks of a branch whose lock file is `head`, with a draft of each of `held`. */
function checks(head: string, held: Record<string, string | null>) {
  const drafts = Object.entries(held).map(([path, lock]) => ({ path, lock }));
  return new DraftCommitChecks(
    { select: () => ({ from: () => ({ where: async () => drafts }) }) } as never,
    { file: async () => ({ content: head }) } as never,
    {} as never,
  );
}

describe("checkExtensionCommit", () => {
  const set = lockWith({ "GET /hello": { access: "key" } });
  const drafts = { [LOCK]: set, [LIST]: null, [RUNTIME]: null, "notes.md": null };

  it("takes what the project sets on a route whole: the lock file, the list and the runtime", async () => {
    const subject = checks(lockWith({}), drafts);
    await expect(subject.checkExtensionCommit("p", "dev", [LOCK, LIST])).rejects.toThrow(
      `An extension change is committed whole: also take ${RUNTIME}`,
    );
    await expect(subject.checkExtensionCommit("p", "dev", [LIST])).rejects.toThrow(
      `An extension change is committed whole: also take ${LOCK}, ${RUNTIME}`,
    );
    await expect(
      subject.checkExtensionCommit("p", "dev", [LOCK, LIST, RUNTIME]),
    ).resolves.toBeUndefined();
  });

  it("asks nothing when the extensions and their routes are as the branch has them", async () => {
    await expect(
      checks(set, drafts).checkExtensionCommit("p", "dev", [LOCK]),
    ).resolves.toBeUndefined();
    await expect(
      checks(set, { [LIST]: null, [RUNTIME]: null }).checkExtensionCommit("p", "dev", [LIST]),
    ).resolves.toBeUndefined();
  });

  it("leaves a commit of other files alone", async () => {
    await expect(
      checks(lockWith({}), drafts).checkExtensionCommit("p", "dev", ["notes.md"]),
    ).resolves.toBeUndefined();
  });
});
