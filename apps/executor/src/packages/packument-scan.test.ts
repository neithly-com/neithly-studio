import { describe, expect, it } from "vitest";

import { PackumentScanner } from "#src/packages/packument-scan";

const DOCUMENT = {
  _id: "necord",
  name: "necord",
  "dist-tags": { latest: "7.1.2", next: "8.0.0-beta.1" },
  description: "Discord bots using NestJS",
  versions: {
    "7.1.1": { license: "MIT", readme: "{ not this }" },
    "7.1.2": {
      license: "MIT",
      scripts: { postinstall: 'echo "}" && echo \\ ', test: "vitest" },
      dependencies: { "discord.js": "^14" },
      nested: [{ a: [1, 2, { b: "]" }] }, "}", 3],
    },
    "8.0.0-beta.1": { license: "MIT" },
  },
  time: { "7.1.1": "2026-11-01T00:00:00.000Z", "7.1.2": "2026-12-23T00:00:00.000Z" },
  maintainers: [{ name: "a" }, { name: "b" }],
  readme: '# Necord\n\n```json\n{ "a": "\\"quoted\\"" }\n```\n',
  number: 42,
  flag: true,
  nothing: null,
};

function scan(text: string, wanted: string, size = text.length) {
  const scanner = new PackumentScanner(wanted);
  for (let at = 0; at < text.length; at += size) scanner.push(text.slice(at, at + size));
  return scanner.result();
}

describe("the scan of a package document (docs/test-plan: npm packages, invalid input and bounds)", () => {
  const text = JSON.stringify(DOCUMENT, null, 2);

  it("keeps the fields the page reads, the version asked for and the names of all the versions", () => {
    const found = scan(text, "7.1.2");
    expect(found.resolved).toBe("7.1.2");
    expect(found.version).toEqual(DOCUMENT.versions["7.1.2"]);
    expect(found.versionNames).toEqual(["7.1.1", "7.1.2", "8.0.0-beta.1"]);
    expect(found.fields).toEqual({
      "dist-tags": DOCUMENT["dist-tags"],
      description: DOCUMENT.description,
      time: DOCUMENT.time,
      maintainers: DOCUMENT.maintainers,
      readme: DOCUMENT.readme,
    });
  });

  it("leaves out a kept value past its bound instead of holding it, and reads on", () => {
    const big = JSON.stringify({
      readme: "x".repeat(5 * 1024 * 1024),
      description: "d",
      versions: {},
    });
    const found = scan(big, "latest");
    expect(found.fields.readme).toBeUndefined();
    expect(found.fields.description).toBe("d");
  });

  it("says whether the document came to its end", () => {
    const scanner = new PackumentScanner("1.0.0");
    scanner.push(text.slice(0, text.length - 5));
    expect(scanner.complete).toBe(false);
    scanner.push(text.slice(text.length - 5));
    expect(scanner.complete).toBe(true);
  });

  it("resolves a tag through dist-tags, which come before the versions", () => {
    const found = scan(text, "next");
    expect(found.resolved).toBe("8.0.0-beta.1");
    expect(found.version).toEqual({ license: "MIT" });
  });

  it("gives the same answer whatever the size of the chunks it arrives in, down to one character", () => {
    const whole = scan(text, "7.1.2");
    for (const size of [1, 2, 3, 7, 64]) expect(scan(text, "7.1.2", size)).toEqual(whole);
    const compact = JSON.stringify(DOCUMENT);
    expect(scan(compact, "7.1.2", 1)).toEqual(whole);
  });

  it("finds no version that the document does not have, and the tag it cannot resolve", () => {
    expect(scan(text, "9.9.9").version).toBeUndefined();
    expect(scan(text, "nothing-here").resolved).toBeUndefined();
  });

  it("does not mistake text inside a string for structure", () => {
    const tricky = {
      "dist-tags": { latest: "1.0.0" },
      readme: 'a "}" {',
      versions: { "1.0.0": { x: "]}" } },
    };
    const found = scan(JSON.stringify(tricky), "latest", 1);
    expect(found.fields.readme).toBe('a "}" {');
    expect(found.version).toEqual({ x: "]}" });
  });

  it("reads a document with a version that comes before dist-tags as one it has not resolved", () => {
    const odd = JSON.stringify({
      versions: { "1.0.0": { a: 1 } },
      "dist-tags": { latest: "1.0.0" },
    });
    const found = scan(odd, "latest");
    expect(found.resolved).toBe("1.0.0");
    expect(found.version).toBeUndefined();
  });

  it("holds only what it keeps while a very large document goes through it", () => {
    // 60 MB of versions: the scan keeps their names and one manifest.
    const parts = ['{"dist-tags":{"latest":"1.0.299"},"versions":{'];
    const filler = "x".repeat(200_000);
    for (let n = 0; n < 300; n += 1) {
      parts.push(`${n > 0 ? "," : ""}"1.0.${n}":{"readme":"${filler}","n":${n}}`);
    }
    parts.push("}}");
    const document = parts.join("");
    expect(document.length).toBeGreaterThan(60_000_000);
    const scanner = new PackumentScanner("latest");
    for (let at = 0; at < document.length; at += 65_536)
      scanner.push(document.slice(at, at + 65_536));
    const found = scanner.result();
    expect(found.versionNames).toHaveLength(300);
    expect((found.version as { n: number }).n).toBe(299);
  });
});
