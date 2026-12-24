import { describe, expect, it } from "vitest";

import {
  type Candidate,
  type Catalog,
  dependantsOf,
  lockBreaks,
  lockProblems,
  removalSet,
  resolveInstall,
} from "./dependencies";
import { type Extension, extensionSchema, issuesOf } from "./extension";
import { emptyLock, type Lock, lockText, readLock } from "./lock";
import { compareVersions, parseRange, parseVersion, satisfies, versionInRange } from "./versions";

type Relations = Partial<
  Pick<Extension, "provides" | "requires" | "conflicts" | "integrates" | "engines" | "targets">
>;

/** A module of the registry, valid, with the relations a test gives it. */
function module(id: string, version: string, relations: Relations = {}): Extension {
  return extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id,
    name: id
      .split("/")[1]!
      .replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase()),
    version,
    targets: ["nestjs"],
    ...relations,
  });
}

const release = (extension: Extension, flags: Partial<Candidate> = {}): Candidate => ({
  extension,
  verified: true,
  revoked: false,
  ...flags,
});

function catalogOf(releases: Candidate[], unverified: string[] = []): Catalog {
  const byId = (id: string) =>
    releases
      .filter((each) => each.extension.id === id)
      .toSorted((a, b) => (a.extension.version < b.extension.version ? 1 : -1));
  return {
    versionsOf: byId,
    providersOf: (capability) => [
      ...new Set(
        releases
          .filter((each) =>
            (each.extension.provides as readonly string[] | undefined)?.includes(capability),
          )
          .map((each) => each.extension.id),
      ),
    ],
    isVerified: (id) => !unverified.includes(id),
  };
}

const basicAuth = (version = "1.2.0") =>
  module("neithly-com/basic-auth", version, { provides: ["auth.user@1", "auth.password@1"] });
const githubAuth = (version = "1.2.0") =>
  module("neithly-com/github-auth", version, { provides: ["auth.user@1"] });
const permissions = (version = "1.0.0") =>
  module("neithly-com/permissions", version, { requires: [{ capability: "auth.user@1" }] });
const scope = (version = "1.0.0") =>
  module("neithly-com/scope", version, {
    requires: [{ extension: "neithly-com/permissions", range: "^1.0.0" }],
  });

/** A lock that holds these extensions, as the install wrote them. */
function lockWith(...entries: { extension: Extension; reason?: "chosen" | "dependency" }[]): Lock {
  const lock = emptyLock();
  for (const { extension, reason } of entries) {
    const key = extension.id.replace("/", "--");
    lock.extensions[key] = {
      id: extension.id,
      version: extension.version,
      settings: {},
      plan: "",
      apps: ["api"],
      source: { repository: extension.id, folder: "", commit: "abc" },
      files: [],
      tables: [],
      env: [],
      routes: [],
      providers: [],
      nodes: [],
      overrides: {},
      ...(reason ? { reason } : {}),
      ...(extension.provides ? { provides: [...extension.provides] } : {}),
      ...(extension.requires ? { requires: [...extension.requires] } : {}),
      ...(extension.conflicts ? { conflicts: [...extension.conflicts] } : {}),
      ...(extension.integrates ? { integrates: [...extension.integrates] } : {}),
    };
  }
  return lock;
}

const apps = [{ folder: "api", kind: "nestjs" }];
const base = { toolVersion: "v2026.12.27", apps };

describe("comparing pre-releases", () => {
  it("compares their identifiers one by one, numbers as numbers", () => {
    const at = (text: string) => parseVersion(text)!;
    expect(compareVersions(at("1.0.0-beta.2"), at("1.0.0-beta.10"))).toBeLessThan(0);
    expect(compareVersions(at("1.0.0-alpha"), at("1.0.0-beta"))).toBeLessThan(0);
    expect(compareVersions(at("1.0.0-beta"), at("1.0.0-beta.1"))).toBeLessThan(0);
    expect(compareVersions(at("1.0.0-rc.1"), at("1.0.0"))).toBeLessThan(0);
  });
});

describe("a version range", () => {
  it("reads an exact version, ^, ~ and comparators, and nothing else", () => {
    expect(versionInRange("1.4.0", "^1.2.0")).toBe(true);
    expect(versionInRange("2.0.0", "^1.2.0")).toBe(false);
    expect(versionInRange("0.2.9", "^0.2.3")).toBe(true);
    expect(versionInRange("0.3.0", "^0.2.3")).toBe(false);
    expect(versionInRange("1.2.9", "~1.2.0")).toBe(true);
    expect(versionInRange("1.3.0", "~1.2.0")).toBe(false);
    expect(versionInRange("1.5.0", ">=1.0.0 <2.0.0")).toBe(true);
    expect(versionInRange("1.2.0", "1.2.0")).toBe(true);
    for (const wrong of ["", "latest", "*", "^1 || ^2", "1.x", ">=", "a".repeat(61)]) {
      expect(parseRange(wrong), wrong).toBeUndefined();
    }
  });

  it("leaves a pre-release out of every range but the one that names it", () => {
    const pre = parseVersion("2.0.0-rc.1")!;
    expect(satisfies(pre, parseRange(">=1.0.0")!)).toBe(false);
    expect(satisfies(pre, parseRange("2.0.0-rc.1")!)).toBe(true);
  });
});

describe("the manifest of an extension that knows others", () => {
  it("reads provides, requires, conflicts and integrates, and refuses what it does not read", () => {
    const ok = module("neithly-com/x", "1.0.0", {
      provides: ["auth.user@1"],
      requires: [
        { extension: "neithly-com/permissions", range: "^1.0.0" },
        { capability: "auth.user@1" },
      ],
      integrates: [{ extension: "neithly-com/scope", range: ">=1.0.0" }],
      conflicts: [
        {
          extension: "acme-corp/auth",
          range: ">=1.0.0",
          reason: { en: "Same table", fr: "Même table" },
        },
      ],
    });
    expect(ok.requires).toHaveLength(2);
    const manifest = {
      manifest: 2,
      kind: "module",
      id: "neithly-com/x",
      name: "X",
      version: "1.0.0",
      targets: ["nestjs"],
    };
    const issues = (extra: object) => {
      const read = extensionSchema.safeParse({ ...manifest, ...extra });
      return read.success ? "" : issuesOf(read.error);
    };
    // A key that would promise what nothing does is refused, not dropped.
    expect(issues({ requires: [{ extension: "neithly-com/y", optional: true }] })).toMatch(
      /requires/,
    );
    expect(issues({ requires: [{ capability: "acme.pdf@1" }] })).toMatch(
      /Only the capabilities the tool names/,
    );
    expect(issues({ requires: [{ extension: "neithly-com/y", range: "latest" }] })).toMatch(
      /A version range/,
    );
    expect(issues({ requires: [{ extension: "neithly-com/x" }] })).toMatch(/does not name itself/);
    expect(issues({ conflicts: [{ extension: "acme-corp/y" }] })).toMatch(/conflicts/);
  });
});

describe("installing an extension that needs a capability", () => {
  it("asks for nothing when the project has a giver already", () => {
    const lock = lockWith({ extension: basicAuth() });
    const out = resolveInstall({
      ...base,
      root: permissions(),
      lock,
      catalog: catalogOf([release(permissions()), release(basicAuth())]),
    });
    expect(out.problems).toEqual([]);
    expect(out.choices).toEqual([]);
    expect(out.steps.map((step) => [step.key, step.action])).toEqual([
      ["neithly-com--permissions", "add"],
    ]);
    expect(out.satisfied).toEqual([
      {
        capability: "auth.user@1",
        by: "neithly-com--basic-auth",
        version: "1.2.0",
        asked: "neithly-com--permissions",
      },
    ]);
  });

  it("makes the person choose between givers, officials first, and never picks one alone", () => {
    const catalog = catalogOf(
      [
        release(permissions()),
        release(githubAuth()),
        release(basicAuth()),
        release(module("acme-corp/sso", "0.9.1", { provides: ["auth.user@1"] }), {
          verified: false,
        }),
      ],
      ["acme-corp/sso"],
    );
    const out = resolveInstall({ ...base, root: permissions(), lock: emptyLock(), catalog });
    expect(out.choices).toHaveLength(1);
    expect(out.choices[0]!.capability).toBe("auth.user@1");
    expect(out.choices[0]!.options.map((option) => option.id).at(-1)).toBe("acme-corp/sso");
    expect(out.choices[0]!.options.at(-1)!.verified).toBe(false);
  });

  it("adds the giver chosen before the extension, as a dependency", () => {
    const catalog = catalogOf([
      release(permissions()),
      release(basicAuth()),
      release(githubAuth()),
    ]);
    const out = resolveInstall({
      ...base,
      root: permissions(),
      lock: emptyLock(),
      catalog,
      use: { "auth.user@1": "neithly-com/basic-auth" },
    });
    expect(out.problems).toEqual([]);
    expect(out.choices).toEqual([]);
    expect(out.steps.map((step) => [step.key, step.action, step.reason])).toEqual([
      ["neithly-com--basic-auth", "add", "dependency"],
      ["neithly-com--permissions", "add", "chosen"],
    ]);
    expect(out.steps[0]!.requiredBy).toEqual(["neithly-com--permissions"]);
  });

  it("says so when no extension of the registry gives it", () => {
    const out = resolveInstall({
      ...base,
      root: permissions(),
      lock: emptyLock(),
      catalog: catalogOf([release(permissions())]),
    });
    expect(out.problems.join()).toMatch(/no extension of the registry gives it/);
  });

  it("offers a giver of the project that predates capabilities, to be updated", () => {
    const old = module("neithly-com/basic-auth", "1.1.0");
    const lock = lockWith({ extension: old });
    const out = resolveInstall({
      ...base,
      root: permissions(),
      lock,
      catalog: catalogOf([release(permissions()), release(basicAuth("1.2.0")), release(old)]),
    });
    expect(out.choices[0]!.options).toEqual([
      expect.objectContaining({ id: "neithly-com/basic-auth", version: "1.2.0", installed: true }),
    ]);
    const chosen = resolveInstall({
      ...base,
      root: permissions(),
      lock,
      catalog: catalogOf([release(permissions()), release(basicAuth("1.2.0")), release(old)]),
      use: { "auth.user@1": "neithly-com/basic-auth" },
    });
    expect(chosen.steps.map((step) => [step.key, step.action, step.version])).toEqual([
      ["neithly-com--basic-auth", "update", "1.2.0"],
      ["neithly-com--permissions", "add", "1.0.0"],
    ]);
  });
});

describe("installing an extension that needs another by its id", () => {
  it("brings the extension in the newest release the range accepts", () => {
    const catalog = catalogOf([
      release(scope()),
      release(permissions("1.0.0")),
      release(permissions("1.4.0")),
      release(permissions("2.0.0")),
      release(basicAuth()),
    ]);
    const out = resolveInstall({
      ...base,
      root: scope(),
      lock: lockWith({ extension: basicAuth() }),
      catalog,
    });
    expect(out.problems).toEqual([]);
    expect(out.steps.map((step) => `${step.key}@${step.version}`)).toEqual([
      "neithly-com--permissions@1.4.0",
      "neithly-com--scope@1.0.0",
    ]);
  });

  it("keeps the version of the project when it fits, and never goes back to an older one", () => {
    const catalog = catalogOf([
      release(scope()),
      release(permissions("1.0.0")),
      release(permissions("1.4.0")),
      release(basicAuth()),
    ]);
    const kept = resolveInstall({
      ...base,
      root: scope(),
      lock: lockWith({ extension: basicAuth() }, { extension: permissions("1.2.0") }),
      catalog,
    });
    expect(kept.steps.find((step) => step.key === "neithly-com--permissions")).toMatchObject({
      action: "keep",
      version: "1.2.0",
    });
    const tooNew = resolveInstall({
      ...base,
      root: scope(),
      lock: lockWith({ extension: basicAuth() }, { extension: permissions("2.1.0") }),
      catalog,
    });
    expect(tooNew.problems.join()).toMatch(/never goes back to an older one/);
  });

  it("takes an older release when the tool is too old for the newest", () => {
    const newest = module("neithly-com/permissions", "1.4.0", {
      requires: [{ capability: "auth.user@1" }],
      engines: { "neithly-studio": ">=2027.01.15" },
    });
    const catalog = catalogOf([
      release(scope()),
      release(newest),
      release(permissions("1.0.0")),
      release(basicAuth()),
    ]);
    const out = resolveInstall({
      ...base,
      root: scope(),
      lock: lockWith({ extension: basicAuth() }),
      catalog,
    });
    expect(out.steps.find((step) => step.key === "neithly-com--permissions")!.version).toBe(
      "1.0.0",
    );
  });

  it("leaves out a revoked release", () => {
    const catalog = catalogOf([
      release(scope()),
      release(permissions("1.4.0"), { revoked: true }),
      release(permissions("1.0.0")),
      release(basicAuth()),
    ]);
    const out = resolveInstall({
      ...base,
      root: scope(),
      lock: lockWith({ extension: basicAuth() }),
      catalog,
    });
    expect(out.steps.find((step) => step.key === "neithly-com--permissions")!.version).toBe(
      "1.0.0",
    );
  });

  it("refuses an extension that is for other kinds of application than the target", () => {
    const python = module("neithly-com/py", "1.0.0", { targets: ["fastapi"] });
    const out = resolveInstall({
      ...base,
      root: python,
      lock: emptyLock(),
      catalog: catalogOf([release(python)]),
    });
    expect(out.problems.join()).toMatch(/is for fastapi: apps\/api is a nestjs application/);
  });
});

describe("the limits of what an install brings", () => {
  const a = (requires: Relations["requires"]) => module("acme-corp/a", "1.0.0", { requires });

  it("refuses a cycle, with the loop in the message", () => {
    const x = a([{ extension: "acme-corp/b" }]);
    const y = module("acme-corp/b", "1.0.0", { requires: [{ extension: "acme-corp/a" }] });
    const out = resolveInstall({
      ...base,
      root: x,
      lock: emptyLock(),
      catalog: catalogOf([release(x), release(y)], ["acme-corp/a", "acme-corp/b"]),
    });
    expect(out.problems.join()).toMatch(
      /need each other: acme-corp\/a → acme-corp\/b → acme-corp\/a/,
    );
  });

  it("allows a chain of two and refuses one of three", () => {
    const c = module("acme-corp/c", "1.0.0");
    const b = module("acme-corp/b", "1.0.0", { requires: [{ extension: "acme-corp/c" }] });
    const two = a([{ extension: "acme-corp/b" }]);
    const unverified = ["acme-corp/a", "acme-corp/b", "acme-corp/c", "acme-corp/d"];
    const ok = resolveInstall({
      ...base,
      root: two,
      lock: emptyLock(),
      catalog: catalogOf([release(two), release(b), release(c)], unverified),
    });
    expect(ok.problems).toEqual([]);
    const d = module("acme-corp/d", "1.0.0", { requires: [{ extension: "acme-corp/a" }] });
    const long = resolveInstall({
      ...base,
      root: d,
      lock: emptyLock(),
      catalog: catalogOf([release(d), release(two), release(b), release(c)], unverified),
    });
    expect(long.problems.join()).toMatch(/needs a chain of 3 extensions: at most 2/);
  });

  it("refuses more than twenty extensions", () => {
    const leaves = Array.from({ length: 20 }, (_, index) => module(`acme-corp/l${index}`, "1.0.0"));
    const middles = Array.from({ length: 10 }, (_, index) =>
      module(`acme-corp/m${index}`, "1.0.0", {
        requires: [leaves[index * 2]!, leaves[index * 2 + 1]!].map((leaf) => ({
          extension: leaf.id,
        })),
      }),
    );
    const root = a(middles.map((middle) => ({ extension: middle.id })));
    const all = [root, ...middles, ...leaves];
    const out = resolveInstall({
      ...base,
      root,
      lock: emptyLock(),
      catalog: catalogOf(
        all.map((each) => release(each)),
        all.map((each) => each.id),
      ),
    });
    expect(out.problems.join()).toMatch(/more than 20 extensions/);
  });

  it("refuses a verified extension that needs one nobody verified", () => {
    const x = a([{ extension: "acme-corp/zip" }]);
    const zip = module("acme-corp/zip", "1.0.0");
    const out = resolveInstall({
      ...base,
      root: x,
      lock: emptyLock(),
      catalog: catalogOf([release(x), release(zip)], ["acme-corp/zip"]),
    });
    expect(out.problems.join()).toMatch(/verified and needs acme-corp\/zip, which is not/);
  });
});

describe("an extension that refuses another", () => {
  const reason = { en: "Same users table", fr: "Même table d'utilisateurs" };
  const express = (extra: Relations = {}) =>
    module("acme-corp/auth-express", "1.0.0", {
      conflicts: [{ extension: "neithly-com/basic-auth", range: ">=1.0.0", reason }],
      ...extra,
    });

  it("is refused when the extension it names is in the project, with its reason", () => {
    const out = resolveInstall({
      ...base,
      root: express(),
      lock: lockWith({ extension: basicAuth() }),
      catalog: catalogOf([release(express(), { verified: false })], ["acme-corp/auth-express"]),
    });
    expect(out.problems.join()).toMatch(
      /acme-corp\/auth-express cannot live with neithly-com\/basic-auth: Same users table/,
    );
    expect(out.conflicts).toEqual([
      {
        by: "acme-corp--auth-express",
        against: "neithly-com--basic-auth",
        reason,
        overridable: true,
      },
    ]);
  });

  it("is refused the other way round: the declaring extension is in the project", () => {
    const installed = express();
    const out = resolveInstall({
      ...base,
      root: basicAuth(),
      lock: lockWith({ extension: installed }),
      catalog: catalogOf([release(basicAuth())], ["acme-corp/auth-express"]),
    });
    expect(out.problems.join()).toMatch(
      /acme-corp\/auth-express cannot live with neithly-com\/basic-auth/,
    );
  });

  it("does not apply to a version outside its range", () => {
    const out = resolveInstall({
      ...base,
      root: express(),
      lock: lockWith({ extension: basicAuth("0.9.0") }),
      catalog: catalogOf([release(express())], ["acme-corp/auth-express"]),
    });
    expect(out.problems).toEqual([]);
  });

  it("can be set aside by the person when its author is not verified, never when it is", () => {
    const unverified = resolveInstall({
      ...base,
      root: express(),
      lock: lockWith({ extension: basicAuth() }),
      catalog: catalogOf([release(express())], ["acme-corp/auth-express"]),
      allowDeclared: true,
    });
    expect(unverified.problems).toEqual([]);
    const official = module("neithly-com/stripe", "1.0.0", {
      conflicts: [{ extension: "neithly-com/basic-auth", reason }],
    });
    const verified = resolveInstall({
      ...base,
      root: official,
      lock: lockWith({ extension: basicAuth() }),
      catalog: catalogOf([release(official)]),
      allowDeclared: true,
    });
    expect(verified.problems.join()).toMatch(/cannot live with/);
    expect(verified.conflicts[0]!.overridable).toBe(false);
  });

  it("can name a capability", () => {
    const x = module("acme-corp/own-login", "1.0.0", {
      conflicts: [{ capability: "auth.user@1", reason }],
    });
    const out = resolveInstall({
      ...base,
      root: x,
      lock: lockWith({ extension: githubAuth() }),
      catalog: catalogOf([release(x)], ["acme-corp/own-login"]),
    });
    expect(out.problems.join()).toMatch(/cannot live with neithly-com\/github-auth/);
  });

  it("only warns of two extensions that were together before this install", () => {
    const lock = lockWith({ extension: express() }, { extension: basicAuth() });
    const unrelated = module("acme-corp/unrelated", "1.0.0");
    const out = resolveInstall({
      ...base,
      root: unrelated,
      lock,
      catalog: catalogOf([release(unrelated)], ["acme-corp/unrelated"]),
    });
    expect(out.problems).toEqual([]);
    expect(out.warnings.join()).toMatch(/cannot live with/);
  });
});

describe("an extension that adapts to another", () => {
  it("says whether it adapts, by the version in the project, and never asks for it", () => {
    const profiles = module("neithly-com/profiles", "1.0.0", {
      integrates: [{ extension: "neithly-com/scope", range: ">=1.2.0" }],
    });
    const catalog = catalogOf([release(profiles)]);
    const without = resolveInstall({ ...base, root: profiles, lock: emptyLock(), catalog });
    expect(without.problems).toEqual([]);
    expect(without.adaptations).toEqual([
      {
        extension: "neithly-com--profiles",
        to: "neithly-com--scope",
        range: ">=1.2.0",
        active: false,
      },
    ]);
    const old = resolveInstall({
      ...base,
      root: profiles,
      lock: lockWith({ extension: scope("1.0.0") }),
      catalog,
    });
    expect(old.adaptations[0]!.active).toBe(false);
    const there = resolveInstall({
      ...base,
      root: profiles,
      lock: lockWith({ extension: scope("1.3.0") }),
      catalog,
    });
    expect(there.adaptations[0]!.active).toBe(true);
  });
});

describe("updating an extension that others in the project need", () => {
  const catalogOfBoth = (...more: Candidate[]) =>
    catalogOf([
      release(basicAuth("1.2.0")),
      release(permissions("1.0.0")),
      release(scope("1.0.0")),
      ...more,
    ]);

  it("updates what asks for a range the new version leaves, when a release accepts it", () => {
    const permissions2 = module("neithly-com/permissions", "2.0.0", {
      requires: [{ capability: "auth.user@1" }],
    });
    const scope2 = module("neithly-com/scope", "1.1.0", {
      requires: [{ extension: "neithly-com/permissions", range: "^2.0.0" }],
    });
    const result = resolveInstall({
      ...base,
      root: permissions2,
      lock: lockWith(
        { extension: basicAuth() },
        { extension: permissions() },
        { extension: scope() },
      ),
      catalog: catalogOfBoth(release(permissions2), release(scope2)),
    });
    expect(result.problems).toEqual([]);
    const step = result.steps.find((each) => each.key === "neithly-com--scope")!;
    expect(step).toMatchObject({ action: "update", version: "1.1.0" });
    expect(step.follows).toEqual(["neithly-com--permissions"]);
  });

  it("refuses, writing nothing, when no release of what needs it accepts the new version", () => {
    const permissions2 = module("neithly-com/permissions", "2.0.0", {
      requires: [{ capability: "auth.user@1" }],
    });
    const result = resolveInstall({
      ...base,
      root: permissions2,
      lock: lockWith(
        { extension: basicAuth() },
        { extension: permissions() },
        { extension: scope() },
      ),
      catalog: catalogOfBoth(release(permissions2)),
    });
    expect(result.problems.join("\n")).toContain(
      "no release of neithly-com/scope accepts the new one",
    );
  });
});

describe("the lock of a project", () => {
  it("has no problem when what each extension needs is there", () => {
    const lock = lockWith(
      { extension: basicAuth() },
      { extension: permissions() },
      { extension: scope() },
    );
    expect(lockProblems(lock)).toEqual([]);
  });

  it("gives what a missing extension or capability breaks, as data", () => {
    expect(lockBreaks(lockWith({ extension: basicAuth() }, { extension: permissions() }))).toEqual(
      [],
    );
    expect(lockBreaks(lockWith({ extension: permissions() }))).toEqual([
      { broken: "neithly-com--permissions", lacks: { capability: "auth.user@1" } },
    ]);
    expect(lockBreaks(lockWith({ extension: scope() }))).toEqual([
      { broken: "neithly-com--scope", lacks: { extension: "neithly-com/permissions" } },
    ]);
  });

  it("says what a merge of two good branches left broken", () => {
    const missing = lockWith({ extension: permissions() });
    expect(lockProblems(missing).join()).toMatch(
      /needs auth.user@1, which no extension of the project gives/,
    );
    const lone = lockWith({ extension: scope() });
    expect(lockProblems(lone).join()).toMatch(
      /needs neithly-com\/permissions, which is not in the project/,
    );
    const old = lockWith(
      { extension: permissions("2.0.0") },
      { extension: scope() },
      { extension: basicAuth() },
    );
    expect(lockProblems(old).join()).toMatch(
      /needs neithly-com\/permissions \^1.0.0, and the project has 2.0.0/,
    );
  });

  it("finds a cycle written by hand", () => {
    const lock = lockWith(
      { extension: module("acme-corp/a", "1.0.0", { requires: [{ extension: "acme-corp/b" }] }) },
      { extension: module("acme-corp/b", "1.0.0", { requires: [{ extension: "acme-corp/a" }] }) },
    );
    expect(lockProblems(lock).join()).toMatch(/need each other/);
  });

  it("is written at version 3 only when an extension says how it knows the others", () => {
    expect(
      JSON.parse(lockText(lockWith({ extension: module("acme-corp/a", "1.0.0") }))).version,
    ).toBe(1);
    const text = lockText(lockWith({ extension: basicAuth() }));
    expect(JSON.parse(text).version).toBe(3);
    expect(readLock(text).extensions["neithly-com--basic-auth"]!.provides).toEqual([
      "auth.user@1",
      "auth.password@1",
    ]);
  });
});

describe("what a removal needs to take with it", () => {
  const lock = lockWith(
    { extension: basicAuth() },
    { extension: permissions() },
    { extension: scope() },
  );

  it("names the extensions that need it", () => {
    expect(dependantsOf(lock, "neithly-com--permissions")).toEqual(["neithly-com--scope"]);
    expect(dependantsOf(lock, "neithly-com--basic-auth")).toEqual(["neithly-com--permissions"]);
    expect(dependantsOf(lock, "neithly-com--scope")).toEqual([]);
  });

  it("does not count a capability another extension gives too", () => {
    const both = lockWith(
      { extension: basicAuth() },
      { extension: githubAuth() },
      { extension: permissions() },
    );
    expect(dependantsOf(both, "neithly-com--basic-auth")).toEqual([]);
  });

  it("orders the removal with what needs it first", () => {
    expect(removalSet(lock, "neithly-com--basic-auth")).toEqual([
      "neithly-com--scope",
      "neithly-com--permissions",
      "neithly-com--basic-auth",
    ]);
  });
});
