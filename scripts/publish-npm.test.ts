import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { publishAll, type State, stateOf } from "#scripts/publish-npm";

const sdk = { name: "@neithly-com/sdk", version: "0.2.0" };

describe("where a version stands on npm", () => {
  const asked: string[] = [];
  const answer = (status: number, body: unknown = {}) =>
    stateOf(sdk, async (url) => {
      asked.push(url);
      return new Response(JSON.stringify(body), { status });
    });

  it("is new, or published already", async () => {
    expect(await answer(200, { versions: { "0.1.0": {} } })).toBe("new");
    expect(await answer(200, { versions: { "0.1.0": {}, "0.2.0": {} } })).toBe("published");
    expect(asked[0]).toBe("https://registry.npmjs.org/@neithly-com%2fsdk");
  });

  it("is the first of a package npm does not know", async () => {
    expect(await answer(404)).toBe("first");
  });

  it("is not guessed when npm fails", async () => {
    await expect(answer(503)).rejects.toThrow("npm answered 503");
    await expect(answer(200)).rejects.toThrow("no versions");
  });
});

describe("publishing the packages of a run", () => {
  const publishing = async (states: Record<string, State | Error>) => {
    const folder = mkdtempSync(join(tmpdir(), "publish-npm-"));
    for (const name of Object.keys(states)) writeFileSync(join(folder, `${name}.tgz`), "");
    const published: string[] = [];
    const said: string[] = [];
    const result = publishAll(folder, {
      read: (tarball) => ({ name: basename(tarball, ".tgz"), version: "1.0.0" }),
      state: async ({ name }) => {
        const state = states[name]!;
        if (state instanceof Error) throw state;
        return state;
      },
      publish: (tarball) => published.push(basename(tarball)),
      say: (text) => said.push(text),
    });
    return { result, published, said };
  };

  it("publishes the new ones alone, the SDK first", async () => {
    const both = await publishing({ "neithly-studio": "new", "neithly-com-sdk": "new" });
    await both.result;
    expect(both.published).toEqual(["neithly-com-sdk.tgz", "neithly-studio.tgz"]);
    const one = await publishing({ "neithly-studio": "new", "neithly-com-sdk": "published" });
    await one.result;
    expect(one.published).toEqual(["neithly-studio.tgz"]);
  });

  it("leaves the first version to the owner, and says so", async () => {
    const { result, published, said } = await publishing({ "neithly-studio": "first" });
    await result;
    expect(published).toEqual([]);
    expect(said).toEqual([expect.stringMatching(/^::warning::neithly-studio .* by hand$/)]);
  });

  it("publishes nothing when npm does not answer for one of them", async () => {
    const { result, published } = await publishing({ a: "new", b: new Error("down") });
    await expect(result).rejects.toThrow("down");
    expect(published).toEqual([]);
    await expect((await publishing({})).result).rejects.toThrow("No package");
  });
});

describe("the workflow that publishes", () => {
  type Job = { permissions?: Record<string, string>; steps: { run?: string }[] };
  const text = readFileSync(
    join(import.meta.dirname, "..", ".github", "workflows", "publish-npm.yml"),
    "utf8",
  );
  const { jobs, permissions } = parse(text) as {
    jobs: Record<"pack" | "publish", Job>;
    permissions: Record<string, string>;
  };

  it("holds no token, and gives the right to publish to a job that installs nothing", () => {
    expect(text).not.toMatch(/secrets\.|NODE_AUTH_TOKEN/);
    expect(permissions).toEqual({ contents: "read" });
    expect(jobs.pack.permissions).toBeUndefined();
    expect(jobs.publish.permissions).toEqual({ contents: "read", "id-token": "write" });
    expect(jobs.publish.steps.flatMap(({ run }) => run ?? [])).toEqual([
      "node scripts/publish-npm.ts npm-packages",
    ]);
  });
});
