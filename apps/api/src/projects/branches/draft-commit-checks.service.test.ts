import { describe, expect, it } from "vitest";

import { DraftCommitChecks } from "#src/projects/branches/draft-commit-checks.service";

const LOCK = "neithly-studio.extensions.json";
const LIST = "apps/api/src/extensions.ts";
const RUNTIME = "packages/extension-sdk/src/route/run-route.ts";

const lockWith = (overrides: object, given: object = {}, services?: Record<string, string>) =>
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
        ...given,
      },
    },
    ...(services ? { services } : {}),
  });

/** The checks of a branch whose lock file is `head`, with a draft of each of `held`. */
function checks(head: string, held: Record<string, string | null>, tracked: string[] = []) {
  const drafts = Object.entries(held).map(([path, lock]) => ({
    path,
    lock,
    baseSha: tracked.includes(path) ? "a".repeat(40) : null,
  }));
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

  it.each([
    ["the base address", { baseAddress: "/hi" }],
    ["the settings", { settings: { polite: true }, plan: "polite=true" }],
    ["the services it may use", { asks: ["email"], allows: ["email"] }],
  ])("takes a change of %s whole", async (_, given) => {
    const subject = checks(lockWith({}), { ...drafts, [LOCK]: lockWith({}, given) });
    await expect(subject.checkExtensionCommit("p", "dev", [LOCK])).rejects.toThrow(
      `An extension change is committed whole: also take ${LIST}, ${RUNTIME}`,
    );
  });

  it("takes who answers a service whole, with the file where the project does", async () => {
    const ANSWER = "apps/api/src/email.answer.ts";
    const chosen = lockWith({}, {}, { email: "project" });
    const subject = checks(lockWith({}), { [LOCK]: chosen, [LIST]: null, [ANSWER]: null });
    await expect(subject.checkExtensionCommit("p", "dev", [LOCK, LIST])).rejects.toThrow(
      `An extension change is committed whole: also take ${ANSWER}`,
    );
    // Written before, the file is code of the project like any other.
    const held = {
      [LOCK]: lockWith({}, { baseAddress: "/hi" }, { email: "project" }),
      [ANSWER]: null,
    };
    await expect(
      checks(chosen, held, [ANSWER]).checkExtensionCommit("p", "dev", [LOCK]),
    ).resolves.toBeUndefined();
    // Its choice left for an extension, nothing imports it.
    const left = checks(chosen, { [LOCK]: lockWith({}), [ANSWER]: null });
    await expect(left.checkExtensionCommit("p", "dev", [LOCK])).resolves.toBeUndefined();
  });

  it("asks for the file to fill in of an application the extension comes to", async () => {
    const ANSWER = "apps/worker/src/email.answer.ts";
    const services = { email: "project" };
    const next = lockWith({}, { apps: ["api", "worker"] }, services);
    const subject = checks(lockWith({}, {}, services), { [LOCK]: next, [ANSWER]: null });
    await expect(subject.checkExtensionCommit("p", "dev", [LOCK])).rejects.toThrow(
      `An extension change is committed whole: also take ${ANSWER}`,
    );
  });

  it("asks for the package of an extension only when it is written again", async () => {
    const CODE = "packages/alice--hello/src/hello.ts";
    const allowed = { [LOCK]: lockWith({}, { allows: ["email"] }), [CODE]: null };
    await expect(
      checks(lockWith({}), allowed).checkExtensionCommit("p", "dev", [LOCK]),
    ).resolves.toBeUndefined();
    const updated = { [LOCK]: lockWith({}, { version: "1.1.0" }), [CODE]: null };
    await expect(
      checks(lockWith({}), updated).checkExtensionCommit("p", "dev", [LOCK]),
    ).rejects.toThrow(`also take ${CODE}`);
  });

  it("takes away the file that answered a service no longer brought", async () => {
    const PAY = "acme--payment.payment";
    const ANSWER = `apps/api/src/${PAY}.answer.ts`;
    const brings = [{ service: PAY, file: "src/payment.service.ts", label: "Payment" }];
    const subject = checks(
      lockWith({}, { brings }, { [PAY]: "project" }),
      { [LOCK]: lockWith({}, { version: "2.0.0" }), [ANSWER]: null },
      [ANSWER],
    );
    await expect(subject.checkExtensionCommit("p", "dev", [LOCK])).rejects.toThrow(
      `also take ${ANSWER}`,
    );
  });

  it("asks for the rules Permissions comes with, which are the person's after that", async () => {
    const RULES = "packages/neithly-com--permissions/data/permissions.json";
    const withRules = (version: string) => {
      const lock = JSON.parse(lockWith({}));
      const hello = lock.extensions["alice--hello"];
      lock.extensions["neithly-com--permissions"] = {
        ...hello,
        id: "neithly-com/permissions",
        version,
      };
      return JSON.stringify(lock);
    };
    const added = checks(lockWith({}), { [LOCK]: withRules("1.0.0"), [RULES]: null });
    await expect(added.checkExtensionCommit("p", "dev", [LOCK])).rejects.toThrow(
      `also take ${RULES}`,
    );
    const updated = checks(withRules("1.0.0"), { [LOCK]: withRules("1.1.0"), [RULES]: null });
    await expect(updated.checkExtensionCommit("p", "dev", [LOCK])).resolves.toBeUndefined();
  });

  it("takes along what another extension writes again: its links, the rules Scope marks", async () => {
    const LINKS = "packages/bob--shop/extension-links.ts";
    const RULES = "packages/neithly-com--permissions/data/permissions.json";
    const withOthers = (ids: string[]) => {
      const lock = JSON.parse(lockWith({}));
      const hello = lock.extensions["alice--hello"];
      for (const id of ids) lock.extensions[id.replace("/", "--")] = { ...hello, id };
      return JSON.stringify(lock);
    };
    const kept = ["bob/shop", "neithly-com/permissions"];
    const added = withOthers([...kept, "neithly-com/scope"]);
    const subject = checks(withOthers(kept), { [LOCK]: added, [LINKS]: null, [RULES]: null });
    await expect(subject.checkExtensionCommit("p", "dev", [LOCK])).rejects.toThrow(
      `also take ${LINKS}, ${RULES}`,
    );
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
