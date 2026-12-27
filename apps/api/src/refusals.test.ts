import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { found, MISSING, missing, refuse } from "#src/refusals";

const WEB = join(import.meta.dirname, "../../web/src/locales");

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

/** The `problem` codes the API throws through `refuse`, with the file that names each. */
function thrown() {
  const codes = new Map<string, string>();
  const pattern = /refuse\s*\.\s*\w+\(\s*"([a-z_]+)"/g;
  // Codes written by hand, where Nest is not reached yet or a class owns its body.
  const classes = /problem:\s*"(wrong_credentials|host_not_allowed)"/g;
  for (const path of sources(join(import.meta.dirname))) {
    const text = readFileSync(path, "utf8");
    for (const match of text.matchAll(pattern)) codes.set(match[1]!, path);
    for (const match of text.matchAll(classes)) codes.set(match[1]!, path);
  }
  // The "not found" with a fixed sentence are said once, in the table of `missing`.
  for (const [code] of Object.values(MISSING)) codes.set(code, "refusals.ts");
  return codes;
}

describe("refuse", () => {
  it("answers with a code and its values next to the English message", () => {
    const error = refuse.conflict("applications_limit", "Too many", { max: 20 });
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual({
      statusCode: 409,
      problem: "applications_limit",
      message: "Too many",
      values: { max: 20 },
    });
  });

  it("leaves the values out when it has none", () => {
    expect(refuse.notFound("no_such_project", "No such project").getResponse()).toEqual({
      statusCode: 404,
      problem: "no_such_project",
      message: "No such project",
    });
  });

  it("has every code it throws said in English and in French by the console", () => {
    const codes = thrown();
    expect(codes.size).toBeGreaterThan(40);
    for (const language of ["en", "fr"]) {
      const words = JSON.parse(readFileSync(join(WEB, language, "errors.json"), "utf8")) as {
        refusal: Record<string, string>;
      };
      const missing = [...codes.keys()].filter((code) => !(code in words.refusal));
      expect(missing, `${language}: codes the console does not say`).toEqual([]);
    }
  });
});

describe("missing and found", () => {
  it("says a not found the way refuse.notFound does", () => {
    expect(missing("project").getResponse()).toEqual(
      refuse.notFound("no_such_project", "No such project").getResponse(),
    );
    expect(missing("environment").getStatus()).toBe(404);
  });

  it("gives the first row of a list, or the value itself", () => {
    expect(found([{ id: "a" }, { id: "b" }], "project")).toEqual({ id: "a" });
    expect(found({ id: "c" }, "project")).toEqual({ id: "c" });
    expect(found(0, "project")).toBe(0);
  });

  it("refuses an empty list, no value, or a value that is null", () => {
    expect(() => found([], "image")).toThrow(missing("image"));
    expect(() => found(undefined, "view")).toThrow(missing("view"));
    expect(() => found(null, "passkey")).toThrow(missing("passkey"));
  });

  it("keeps each code once, with its English sentence", () => {
    const codes = Object.values(MISSING).map(([code]) => code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
