import { describe, expect, it } from "vitest";

import { InvalidRequest } from "#src/names";
import { Registry, RegistryUnavailable } from "#src/packages/registry";
import { NotFound } from "#src/repository";

const PACKUMENT = {
  description: "Discord bots using NestJS",
  readme: "# Necord",
  maintainers: [{ name: "a" }, { name: "b" }],
  "dist-tags": { latest: "7.1.2", next: "8.0.0-beta.1" },
  time: { "7.1.1": "2026-11-01T00:00:00.000Z", "7.1.2": "2026-12-23T00:00:00.000Z" },
  versions: {
    "7.1.1": { license: "MIT" },
    "7.1.2": {
      license: "MIT",
      scripts: { postinstall: "opencollective", test: "vitest" },
      types: "dist/index.d.ts",
      dependencies: { "discord.js": "^14" },
      repository: { type: "git", url: "git+https://github.com/necordjs/necord.git" },
      homepage: "https://necord.org",
    },
  },
};

function registry(answer: (url: string) => Response | Promise<Response>) {
  const asked: string[] = [];
  const client = new Registry("https://registry.test/", async (url) => {
    asked.push(url);
    return answer(url);
  });
  return { client, asked };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Registry (docs/test-plan: npm packages, dependency down and security)", () => {
  it("reads what a package says of itself, at the version a tag points to", async () => {
    const { client, asked } = registry(() => json(PACKUMENT));
    const manifest = await client.manifest("necord");
    expect(asked).toEqual(["https://registry.test/necord"]);
    expect(manifest).toMatchObject({
      version: "7.1.2",
      license: "MIT",
      publishedAt: "2026-12-23T00:00:00.000Z",
      installScripts: { postinstall: "opencollective" },
      types: "included",
      repository: "https://github.com/necordjs/necord",
      maintainers: 2,
      readme: "# Necord",
    });
    expect(manifest.versions.map((entry) => entry.version)).toEqual(["7.1.2", "7.1.1"]);
  });

  it("encodes a scoped name and resolves an exact version", async () => {
    const { client, asked } = registry(() => json(PACKUMENT));
    const manifest = await client.manifest("@necord/pagination", "7.1.1");
    expect(asked).toEqual(["https://registry.test/@necord%2Fpagination"]);
    expect(manifest.version).toBe("7.1.1");
    expect(manifest.installScripts).toEqual({});
  });

  it("answers not found for a missing package or version", async () => {
    await expect(registry(() => json({}, 404)).client.manifest("nope")).rejects.toThrow(NotFound);
    await expect(
      registry(() => json(PACKUMENT)).client.manifest("necord", "9.9.9"),
    ).rejects.toThrow(NotFound);
  });

  it("refuses a bad name or version before any request", async () => {
    const { client, asked } = registry(() => json(PACKUMENT));
    await expect(client.manifest("git+https://x/y.git")).rejects.toThrow(InvalidRequest);
    await expect(client.manifest("necord", "^7")).rejects.toThrow(InvalidRequest);
    expect(asked).toEqual([]);
  });

  it("says the registry is unavailable when it is down, slow to answer wrongly or not JSON", async () => {
    const down = new Registry("https://registry.test", async () => {
      throw new Error("ECONNREFUSED");
    });
    await expect(down.manifest("necord")).rejects.toThrow(RegistryUnavailable);
    await expect(registry(() => json({}, 503)).client.manifest("necord")).rejects.toThrow(
      RegistryUnavailable,
    );
    await expect(
      registry(() => new Response("<html>", { status: 200 })).client.manifest("necord"),
    ).rejects.toThrow(RegistryUnavailable);
  });

  it("gives back only an https address as a link", async () => {
    const hostile = {
      ...PACKUMENT,
      versions: {
        "7.1.2": { repository: "javascript:alert(1)", homepage: "javascript:alert(1)" },
      },
    };
    const manifest = await registry(() => json(hostile)).client.manifest("necord");
    expect(manifest.repository).toBeNull();
  });

  it("searches and drops what is not a package", async () => {
    const { client, asked } = registry(() =>
      json({
        objects: [
          { package: { name: "necord", version: "7.1.2", description: "d", date: "2026-12-23" } },
          { package: { version: "1.0.0" } },
          {},
        ],
      }),
    );
    expect(await client.search(" necord ")).toEqual([
      { name: "necord", version: "7.1.2", description: "d", publishedAt: "2026-12-23" },
    ]);
    expect(asked).toEqual(["https://registry.test/-/v1/search?text=necord&size=20"]);
    await expect(client.search("")).rejects.toThrow(InvalidRequest);
  });

  it("tells which packages run a script, and counts one it cannot read as having one", async () => {
    const { client, asked } = registry((url) => {
      if (url.endsWith("/esbuild"))
        return json({ versions: { "1.0.0": { hasInstallScript: true } } });
      if (url.endsWith("/zod")) return json({ versions: { "4.0.0": {} } });
      return json({}, 503);
    });
    const scripted = await client.withInstallScripts([
      { name: "esbuild", version: "1.0.0" },
      { name: "zod", version: "4.0.0" },
      { name: "broken", version: "1.0.0" },
    ]);
    expect(scripted.toSorted()).toEqual(["broken", "esbuild"]);
    expect(asked).toHaveLength(3);
  });

  it("reads the known vulnerabilities of one version, and says unknown when it cannot", async () => {
    const sent: { url: string; body?: string; method?: string }[] = [];
    const ok = new Registry("https://registry.test", async (url, init) => {
      sent.push({
        url,
        ...(init.body ? { body: init.body } : {}),
        ...(init.method ? { method: init.method } : {}),
      });
      return json({
        necord: [
          {
            id: 1,
            title: "Prototype pollution",
            severity: "critical",
            url: "https://github.com/advisories/x",
          },
          { id: 2, title: "Odd", severity: "weird", url: "javascript:alert(1)" },
          { id: 3, title: "Slow regex", severity: "low", url: "http://insecure.test" },
        ],
      });
    });
    expect(await ok.advisories("necord", "7.1.2")).toEqual([
      {
        id: "1",
        title: "Prototype pollution",
        severity: "critical",
        url: "https://github.com/advisories/x",
      },
      { id: "3", title: "Slow regex", severity: "low", url: null },
    ]);
    expect(sent).toEqual([
      {
        url: "https://registry.test/-/npm/v1/security/advisories/bulk",
        method: "POST",
        body: JSON.stringify({ necord: ["7.1.2"] }),
      },
    ]);
    const none = new Registry("https://registry.test", async () => json({}));
    expect(await none.advisories("necord", "7.1.2")).toEqual([]);
    const refused = new Registry("https://registry.test", async () => json({}, 404));
    expect(await refused.advisories("necord", "7.1.2")).toBeNull();
    const down = new Registry("https://registry.test", async () => {
      throw new Error("down");
    });
    expect(await down.advisories("necord", "7.1.2")).toBeNull();
  });
});
