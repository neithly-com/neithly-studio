import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { APP_KINDS } from "./index";
import { ExtensionStore, SOURCE_FILE } from "./store";

const SHIPPED = join(import.meta.dirname, "..", "extensions");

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

const source = {
  kind: "github",
  repository: "alice/extensions",
  folder: "django",
  ref: "v1.0.0",
  commit: "a".repeat(40),
  installedAt: "2026-12-20T00:00:00.000Z",
};

function temporary() {
  const dir = mkdtempSync(join(tmpdir(), "extensions-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Writes an extension folder: its manifest, its source unless shipped, a model if asked. */
function write(
  dir: string,
  folder: string,
  manifest: unknown,
  options: { source?: unknown; model?: boolean } = {},
) {
  mkdirSync(join(dir, folder), { recursive: true });
  writeFileSync(
    join(dir, folder, "extension.json"),
    typeof manifest === "string" ? manifest : JSON.stringify(manifest),
  );
  if (options.source) writeFileSync(join(dir, folder, SOURCE_FILE), JSON.stringify(options.source));
  if (options.model) mkdirSync(join(dir, folder, "model"));
}

describe("the extensions of an instance", () => {
  it("knows FastAPI from the extension the tool ships, with its model", () => {
    const { kinds, extensions } = new ExtensionStore({ shipped: SHIPPED, installed: "" }).read();
    expect(kinds.map((kind) => kind.id)).toEqual(["nestjs", "vite", "fastapi"]);
    expect(extensions[0]?.source).toEqual({ kind: "shipped" });
    expect(extensions[0]?.model).toBeDefined();
  });

  it("adds those imported after those shipped, with their source, and a model only where there is one", () => {
    const installed = temporary();
    write(installed, "django", guest("django"), { source, model: true });
    write(installed, "go", guest("go"), { source: { ...source, folder: "go" } });
    const store = new ExtensionStore({ shipped: SHIPPED, installed });

    expect(store.read().kinds.map((kind) => kind.id)).toEqual([
      "nestjs",
      "vite",
      "fastapi",
      "django",
      "go",
    ]);
    expect(store.find("django")?.source).toEqual(source);
    expect(store.find("django")?.model).toBe(join(installed, "django", "model"));
    expect(store.find("go")?.model).toBeUndefined();
  });

  // The API imports, the executor runs: neither restarts for it.
  it("reads again once an extension is added or removed", () => {
    const installed = temporary();
    const store = new ExtensionStore({ shipped: "", installed });
    expect(store.read().kinds).toEqual(APP_KINDS);

    const ready = temporary();
    write(ready, "django", guest("django"), { source });
    renameSync(join(ready, "django"), join(installed, "django"));
    expect(store.find("django")).toBeDefined();

    rmSync(join(installed, "django"), { recursive: true });
    expect(store.find("django")).toBeUndefined();
  });

  it("leaves out, and says, an extension that does not parse, is invalid, takes a known id or has no source", () => {
    const installed = temporary();
    write(installed, "broken", "{", { source });
    write(installed, "invalid", { id: "Bad Id" }, { source });
    write(installed, "twice", guest("fastapi"), { source });
    write(installed, "nosource", guest("go"));
    // A folder being copied in, or put aside, is no extension.
    write(installed, ".a1b2", guest("hidden"), { source });
    const said: string[] = [];
    const store = new ExtensionStore({ shipped: SHIPPED, installed }, (line) => said.push(line));

    expect(store.read().kinds.map((kind) => kind.id)).toEqual(["nestjs", "vite", "fastapi"]);
    expect(said).toHaveLength(4);
    expect(said.find((line) => line.includes("twice"))).toContain("known already");
  });
});
