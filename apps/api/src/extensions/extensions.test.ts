import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { APP_KINDS } from "@repo/app-kinds";
import { describe, expect, it, onTestFinished } from "vitest";

import { INSTALLED_KINDS, readExtensions } from "#src/extensions/extensions";

const guest = (id: string) => ({
  id,
  name: id,
  version: "1.0.0",
  type: "app-kind",
  appKind: {
    family: "api",
    language: "python",
    capabilities: ["admin"],
    run: { built: ".venv/pyvenv.cfg", start: ["uv", "run", "python", "-m", "app"] },
  },
});

function folderOf(extensions: Record<string, unknown>, models: string[] = []) {
  const dir = mkdtempSync(join(tmpdir(), "extensions-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [folder, manifest] of Object.entries(extensions)) {
    mkdirSync(join(dir, folder));
    writeFileSync(
      join(dir, folder, "extension.json"),
      typeof manifest === "string" ? manifest : JSON.stringify(manifest),
    );
  }
  for (const folder of models) {
    mkdirSync(join(dir, folder, "model"), { recursive: true });
  }
  return dir;
}

describe("readExtensions", () => {
  it("knows FastAPI from the extension the tool ships, with its model", () => {
    expect(INSTALLED_KINDS.kinds.map((kind) => kind.id)).toEqual(
      expect.arrayContaining(["nestjs", "vite", "fastapi"]),
    );
    expect(INSTALLED_KINDS.models.has("fastapi")).toBe(true);
  });

  it("adds the kind of each extension, and a model only where its folder has one", () => {
    const dir = folderOf({ django: guest("django"), go: guest("go") }, ["django"]);
    const { kinds, models } = readExtensions(dir);
    expect(kinds.map((kind) => kind.id)).toEqual([
      ...APP_KINDS.map((kind) => kind.id),
      "django",
      "go",
    ]);
    expect([...models.keys()]).toEqual(["django"]);
  });

  // The API starts without the extension rather than not at all.
  it("leaves out an extension that does not parse, is invalid, or takes a known id", () => {
    const dir = folderOf({ broken: "{", invalid: { id: "Bad Id" }, twice: guest("nestjs") });
    expect(readExtensions(dir).kinds).toEqual(APP_KINDS);
  });

  it("knows the built-in kinds alone when the folder is missing", () => {
    expect(readExtensions(join(tmpdir(), "no-such-extensions")).kinds).toEqual(APP_KINDS);
  });
});
