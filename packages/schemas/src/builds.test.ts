import { describe, expect, it } from "vitest";

import { buildDecisions, scriptRuleRefusal, withoutDecisions } from "./builds";

const forms: [string, string, [string, boolean][]][] = [
  ["a block", "permissions:\n  evil:\n    build: false\n", [["evil", false]]],
  ["an indentation of four", "permissions:\n    evil:\n        build: true\n", [["evil", true]]],
  [
    "flow style",
    "allowBuilds: { evil: false, good: true }\n",
    [
      ["evil", false],
      ["good", true],
    ],
  ],
  ["a flow entry of permissions", "permissions:\n  evil: { build: false }\n", [["evil", false]]],
  ["a comment ending the line", "allowBuilds:\n  evil: false # why\n", [["evil", false]]],
  ["a capitalised boolean", "allowBuilds:\n  evil: False\n", [["evil", false]]],
  [
    "quoted names and CRLF",
    "permissions:\r\n  '@scarf/scarf':\r\n    build: false\r\n",
    [["@scarf/scarf", false]],
  ],
  ["an anchor", "x: &no\n  build: false\npermissions:\n  evil: *no\n", [["evil", false]]],
];

describe("what pnpm-workspace.yaml decides on the install scripts", () => {
  it.each(forms)("reads %s", (_name, text, expected) => {
    expect([...(buildDecisions(text) ?? [])]).toEqual(expected);
  });

  it("gives nothing for a file that is not YAML (a tab for an indent) and for no decision", () => {
    expect(buildDecisions("permissions:\n\tevil:\n\t\tbuild: true\n")).toBeUndefined();
    expect([...(buildDecisions("packages:\n  - apps/*\n") ?? [])]).toEqual([]);
  });
});

describe("what a commit of a non-admin may do to the blocks that decide on scripts", () => {
  const blocked = "permissions:\n  a:\n    build: true\n  b:\n    build: false\n";
  const refused: [string, string][] = [
    ["an allowance", "permissions:\n  a:\n    build: true\n  b:\n    build: true\n"],
    ["a new package allowed", "allowBuilds:\n  evil: true\n"],
    ["flow style", "allowBuilds: { evil: true }\n"],
    ["a merge key", "base: &b {evil: true}\nallowBuilds:\n  <<: *b\n"],
    ["a merge key at the root", "base: &b\n  allowBuilds: {evil: true}\n<<: *b\n"],
    ["a boolean of YAML 1.1", "allowBuilds:\n  evil: yes\n"],
    ["on", "allowBuilds:\n  evil: on\n"],
    ["a string", 'allowBuilds:\n  evil: "true"\n'],
    ["an alias", "x: &t true\nallowBuilds:\n  evil: *t\n"],
    ["an alias of the whole block", "x: &b {evil: true}\nallowBuilds: *b\n"],
    ["an anchor in the block", "allowBuilds:\n  evil: &t false\n"],
    ["the old list", "onlyBuiltDependencies:\n  - evil\n"],
    ["all of them", "dangerouslyAllowAllBuilds: true\n"],
    ["kebab-case", "allow-builds:\n  evil: true\n"],
    ["another case", "AllowBuilds:\n  evil: true\n"],
    ["a block that is not a map", "allowBuilds: [evil]\n"],
    ["a file that is not YAML", "allowBuilds:\n\tevil: true\n"],
    ["a file that is not a map", "- allowBuilds\n"],
    ["a duplicate key", "allowBuilds:\n  evil: false\nallowBuilds:\n  evil: true\n"],
  ];
  it.each(refused)("refuses %s", (_name, text) => {
    expect(scriptRuleRefusal(blocked, text)).toBeTypeOf("string");
    expect(scriptRuleRefusal(undefined, text)).toBeTypeOf("string");
  });

  it("lets pass what cannot allow a script", () => {
    // Nothing changed, a package added and blocked, an allowance taken back or removed.
    expect(scriptRuleRefusal(blocked, blocked)).toBeUndefined();
    expect(scriptRuleRefusal(blocked, `${blocked}  c:\n    build: false\n`)).toBeUndefined();
    expect(
      scriptRuleRefusal(blocked, "permissions:\n  a:\n    build: false\n  b:\n    build: false\n"),
    ).toBeUndefined();
    expect(scriptRuleRefusal(blocked, "packages:\n  - apps/*\n")).toBeUndefined();
    expect(
      scriptRuleRefusal(undefined, "packages:\n  - apps/*\ncatalog:\n  zod: ^4.0.0\n"),
    ).toBeUndefined();
    expect(
      scriptRuleRefusal("allowBuilds: { evil: true }\n", "allowBuilds: { evil: false }\n"),
    ).toBeUndefined();
    // What was allowed stays allowed while the rest of the file moves.
    expect(scriptRuleRefusal(blocked, `${blocked}catalog:\n  zod: ^4.0.0\n`)).toBeUndefined();
  });
});

describe("the older spellings of an allowance", () => {
  it("reads onlyBuiltDependencies and dangerouslyAllowAllBuilds as allowances", () => {
    expect(scriptRuleRefusal("", "onlyBuiltDependencies:\n  - esbuild\n")).toContain("esbuild");
    expect(scriptRuleRefusal("", "dangerouslyAllowAllBuilds: true\n")).toContain("*");
    expect(
      scriptRuleRefusal("onlyBuiltDependencies: [esbuild]\n", "onlyBuiltDependencies: [esbuild]\n"),
    ).toBeUndefined();
  });
});

describe("dropping the decisions on the packages that are gone", () => {
  it("removes the entry of the named package from the block pnpm wrote", () => {
    const text =
      "packages:\n  - apps/*\npermissions:\n  esbuild:\n    build: true\n  sharp:\n    build: false\n";
    const next = withoutDecisions(text, new Set(["esbuild"]));
    expect(next).toContain("sharp");
    expect(next).not.toContain("esbuild");
    expect(next).toContain("apps/*");
  });

  it("takes out a block that is left empty, in either spelling", () => {
    expect(
      withoutDecisions("permissions:\n  esbuild:\n    build: false\n", new Set(["esbuild"])),
    ).toBe("{}\n");
    expect(
      withoutDecisions("allowBuilds:\n  esbuild: false\nname: x\n", new Set(["esbuild"])),
    ).toBe("name: x\n");
  });

  it("leaves the text alone when nothing is named or the file cannot be read", () => {
    expect(
      withoutDecisions("permissions:\n  sharp:\n    build: false\n", new Set(["esbuild"])),
    ).toBeUndefined();
    expect(withoutDecisions("a: [", new Set(["esbuild"]))).toBeUndefined();
    expect(withoutDecisions("- a\n- b\n", new Set(["esbuild"]))).toBeUndefined();
  });
});
