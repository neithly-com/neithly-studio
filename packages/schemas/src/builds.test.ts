import { describe, expect, it } from "vitest";

import { buildDecisions, newlyAllowed } from "./builds";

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

  it("lists the packages a text allows that the text before it did not", () => {
    const before = "permissions:\n  a:\n    build: true\n  b:\n    build: false\n";
    const after =
      "permissions:\n  a:\n    build: true\n  b:\n    build: true # now\n  c: { build: true }\n";
    expect(newlyAllowed(before, after)).toEqual(["b", "c"]);
    expect(newlyAllowed(undefined, before)).toEqual(["a"]);
    expect(newlyAllowed(before, "permissions: [unclosed")).toEqual([]);
  });
});

describe("the older spellings of an allowance", () => {
  it("reads onlyBuiltDependencies and dangerouslyAllowAllBuilds as allowances", () => {
    expect(newlyAllowed("", "onlyBuiltDependencies:\n  - esbuild\n")).toEqual(["esbuild"]);
    expect(newlyAllowed("", "dangerouslyAllowAllBuilds: true\n")).toEqual(["*"]);
    expect(
      newlyAllowed("onlyBuiltDependencies: [esbuild]\n", "onlyBuiltDependencies: [esbuild]\n"),
    ).toEqual([]);
  });
});
