import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import type { AppKind, Tool } from "@repo/extensions";
import { describe, expect, it, onTestFinished } from "vitest";

import { type Download, Toolchains, toolsOf } from "#src/toolchains";

function temporary() {
  const dir = mkdtempSync(join(tmpdir(), "toolchains-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A `.tar.gz` holding `uv-linux/uv`, a script, as the archive of uv holds its program. */
function archive() {
  const dir = temporary();
  mkdirSync(join(dir, "uv-linux"));
  writeFileSync(join(dir, "uv-linux", "uv"), "#!/bin/sh\necho uv\n");
  chmodSync(join(dir, "uv-linux", "uv"), 0o755);
  execFileSync("tar", ["-czf", join(dir, "uv.tar.gz"), "-C", dir, "uv-linux"]);
  return readFileSync(join(dir, "uv.tar.gz"));
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const uvOf = (bytes: Buffer, bin = "uv-linux"): Tool => ({
  name: "uv",
  version: "0.14.0",
  env: { UV_PYTHON_DOWNLOADS: "never" },
  downloads: {
    "linux-x64": { url: "https://example.com/uv.tar.gz", sha256: sha256(bytes), bin },
  },
});

/** Serves `bytes`, counting the downloads. */
function serving(bytes: Buffer) {
  const asked: string[] = [];
  const get: Download = async (url) => {
    asked.push(url);
    return bytes;
  };
  return { asked, get };
}

describe("the toolchains of the extensions", () => {
  it("installs a tool on first need, puts it first on the PATH with its variables, and keeps it", async () => {
    const dir = temporary();
    const bytes = archive();
    const { asked, get } = serving(bytes);
    const said: string[] = [];
    const toolchains = new Toolchains(dir, get, "linux-x64");

    const env = await toolchains.environment([uvOf(bytes)], "/usr/bin", (line) => said.push(line));
    const bin = join(dir, "uv", "0.14.0-linux-x64", "uv-linux");
    expect(env).toEqual({ UV_PYTHON_DOWNLOADS: "never", PATH: [bin, "/usr/bin"].join(delimiter) });
    expect(existsSync(join(bin, "uv"))).toBe(true);
    expect(said.join("")).toContain("Installing uv 0.14.0");

    // Another job, another executor that starts: nothing to download again.
    await new Toolchains(dir, get, "linux-x64").environment([uvOf(bytes)], "/usr/bin");
    expect(asked).toHaveLength(1);
  });

  it("downloads a tool once when several jobs need it at once", async () => {
    const bytes = archive();
    const { asked, get } = serving(bytes);
    const toolchains = new Toolchains(temporary(), get, "linux-x64");
    await Promise.all([1, 2, 3].map(() => toolchains.environment([uvOf(bytes)], "/usr/bin")));
    expect(asked).toHaveLength(1);
  });

  // An archive that is not the one named, or that lacks its programs, never runs.
  it("refuses an archive whose SHA-256 differs, or without the folder it names, and installs nothing", async () => {
    const dir = temporary();
    const bytes = archive();
    const other = {
      ...uvOf(bytes),
      downloads: {
        "linux-x64": { ...uvOf(bytes).downloads["linux-x64"]!, sha256: "0".repeat(64) },
      },
    };
    await expect(
      new Toolchains(dir, serving(bytes).get, "linux-x64").environment([other], "/usr/bin"),
    ).rejects.toThrow(/not the one its extension names/);
    await expect(
      new Toolchains(dir, serving(bytes).get, "linux-x64").environment(
        [uvOf(bytes, "nowhere")],
        "/usr/bin",
      ),
    ).rejects.toThrow(/has no nowhere/);
    expect(existsSync(join(dir, "uv", "0.14.0-linux-x64"))).toBe(false);
  });

  it("tries again after a download that failed", async () => {
    const bytes = archive();
    let calls = 0;
    const toolchains = new Toolchains(
      temporary(),
      async () => {
        calls += 1;
        if (calls === 1) throw new Error("offline");
        return bytes;
      },
      "linux-x64",
    );
    await expect(toolchains.environment([uvOf(bytes)], "/usr/bin")).rejects.toThrow("offline");
    await expect(toolchains.environment([uvOf(bytes)], "/usr/bin")).resolves.toHaveProperty("PATH");
  });

  // As on a developer's machine whose platform the extension does not list.
  it("leaves a tool with no download for the platform to the PATH of the machine", async () => {
    const bytes = archive();
    const { asked, get } = serving(bytes);
    const env = await new Toolchains(temporary(), get, "win32-x64").environment(
      [uvOf(bytes)],
      "/usr/bin",
    );
    expect(env).toEqual({});
    expect(asked).toEqual([]);
  });
});

describe("toolsOf", () => {
  const tool = (name: string): Tool => ({ name, version: "1", downloads: {} });
  const kinds: AppKind[] = [
    {
      id: "fastapi",
      label: "FastAPI",
      family: "api",
      language: "python",
      capabilities: ["admin"],
      toolchain: [tool("python"), tool("uv")],
    },
    {
      id: "django",
      label: "Django",
      family: "api",
      language: "python",
      capabilities: ["admin"],
      toolchain: [tool("python"), tool("uv")],
    },
  ];

  it("gives the tools of the kinds of the applications of a checkout, once each", async () => {
    const checkout = temporary();
    for (const [folder, kind] of [
      ["billing", "fastapi"],
      ["admin", "django"],
      ["site", undefined],
    ] as const) {
      mkdirSync(join(checkout, "apps", folder), { recursive: true });
      writeFileSync(
        join(checkout, "apps", folder, "package.json"),
        JSON.stringify(kind ? { nocode: { kind } } : { dependencies: { vite: "8" } }),
      );
    }
    mkdirSync(join(checkout, "apps", "broken"));
    writeFileSync(join(checkout, "apps", "broken", "package.json"), "{");

    expect((await toolsOf(checkout, kinds)).map((each) => each.name)).toEqual(["python", "uv"]);
  });

  it("gives none for a checkout without apps", async () => {
    expect(await toolsOf(temporary(), kinds)).toEqual([]);
  });
});
