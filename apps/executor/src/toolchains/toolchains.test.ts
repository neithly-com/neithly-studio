import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import type { AppKind, Tool } from "@repo/extensions";
import { describe, expect, it, onTestFinished } from "vitest";

import { type Download, Toolchains, toolsOf } from "#src/toolchains/toolchains";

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

  // The executor is root: what an archive says of its files must not be taken at its word.
  it("installs no setuid program, and refuses an archive with anything but files and links", async () => {
    const source = temporary();
    mkdirSync(join(source, "uv-linux"));
    writeFileSync(join(source, "uv-linux", "uv"), "#!/bin/sh\n");
    chmodSync(join(source, "uv-linux", "uv"), 0o6755);
    const pack = () => {
      const file = join(source, "uv.tar.gz");
      execFileSync("tar", ["--mode=u+s,g+s", "-czf", file, "-C", source, "uv-linux"]);
      return readFileSync(file);
    };
    const bytes = pack();
    const dir = temporary();
    await new Toolchains(dir, serving(bytes).get, "linux-x64").environment(
      [uvOf(bytes)],
      "/usr/bin",
    );
    const installed = join(dir, "uv", "0.14.0-linux-x64", "uv-linux", "uv");
    expect(statSync(installed).mode & 0o7000).toBe(0);

    execFileSync("mkfifo", [join(source, "uv-linux", "pipe")]);
    const withPipe = pack();
    const other = temporary();
    await expect(
      new Toolchains(other, serving(withPipe).get, "linux-x64").environment(
        [uvOf(withPipe)],
        "/usr/bin",
      ),
    ).rejects.toThrow(/neither a file/);
    expect(existsSync(join(other, "uv", "0.14.0-linux-x64"))).toBe(false);
  });

  it("never writes through a link the archive put where its own mark goes", async () => {
    const source = temporary();
    const outside = join(temporary(), "kept");
    writeFileSync(outside, "kept");
    mkdirSync(join(source, "uv-linux"));
    symlinkSync(outside, join(source, ".installed"));
    execFileSync("tar", [
      "-czf",
      join(source, "uv.tar.gz"),
      "-C",
      source,
      "uv-linux",
      ".installed",
    ]);
    const bytes = readFileSync(join(source, "uv.tar.gz"));
    await new Toolchains(temporary(), serving(bytes).get, "linux-x64").environment(
      [uvOf(bytes)],
      "/usr/bin",
    );
    expect(readFileSync(outside, "utf8")).toBe("kept");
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

describe("the tools of the extensions gone", () => {
  /** A tool as an install leaves it: its version folder, with the file that says it is whole. */
  function installed(dir: string, name: string, version = "1-linux-x64") {
    mkdirSync(join(dir, name, version), { recursive: true });
    writeFileSync(join(dir, name, version, ".installed"), `${name}\n`);
    writeFileSync(join(dir, name, version, "program"), "x");
  }

  it("removes the tools no extension names any more, and keeps those one does", async () => {
    const dir = temporary();
    installed(dir, "python");
    installed(dir, "uv");
    installed(dir, "pyright");
    const toolchains = new Toolchains(dir);

    const removed = await toolchains.prune([
      { name: "uv", version: "1", downloads: {} },
      { name: "pyright", version: "1", downloads: {} },
    ]);

    expect(removed).toEqual(["python"]);
    expect(existsSync(join(dir, "python"))).toBe(false);
    expect(existsSync(join(dir, "uv", "1-linux-x64", "program"))).toBe(true);
    expect(existsSync(join(dir, "pyright", "1-linux-x64", "program"))).toBe(true);
  });

  // The virtual environments already built point at the interpreter they were made with.
  it("keeps every version of a tool an extension still names, an old one too", async () => {
    const dir = temporary();
    installed(dir, "python", "3.12.1-linux-x64");
    installed(dir, "python", "3.13.18-linux-x64");

    const removed = await new Toolchains(dir).prune([
      { name: "python", version: "3.13.18", downloads: {} },
    ]);

    expect(removed).toEqual([]);
    expect(existsSync(join(dir, "python", "3.12.1-linux-x64", "program"))).toBe(true);
  });

  it("clears the leftovers of an interrupted install, and leaves alone what it did not make", async () => {
    const dir = temporary();
    installed(dir, "python");
    mkdirSync(join(dir, "python", ".3f2a-interrupted"));
    installed(dir, "mine");
    writeFileSync(join(dir, "mine", "notes.txt"), "kept");
    mkdirSync(join(dir, ".hidden"));
    writeFileSync(join(dir, "loose.txt"), "kept");

    expect(await new Toolchains(dir).prune([])).toEqual(["python"]);
    expect(existsSync(join(dir, "python"))).toBe(false);
    // `mine` held a file of its own: its tool goes, the folder and the file stay.
    expect(existsSync(join(dir, "mine", "notes.txt"))).toBe(true);
    expect(existsSync(join(dir, "mine", "1-linux-x64"))).toBe(false);
    expect(existsSync(join(dir, ".hidden"))).toBe(true);
    expect(existsSync(join(dir, "loose.txt"))).toBe(true);
  });

  it("removes nothing of a tool being installed, and nothing where there is no folder", async () => {
    const dir = temporary();
    const bytes = archive();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const toolchains = new Toolchains(dir, async () => {
      await gate;
      return bytes;
    });
    const installing = toolchains.environment([uvOf(bytes)], "/usr/bin");
    // What an install holds while it unpacks: a folder of its own, in the folder of the tool.
    mkdirSync(join(dir, "uv", ".unpacking"), { recursive: true });

    expect(await toolchains.prune([])).toEqual([]);
    expect(existsSync(join(dir, "uv", ".unpacking"))).toBe(true);
    release();
    await installing;

    expect(await toolchains.prune([])).toEqual(["uv"]);
    expect(await new Toolchains(join(dir, "nowhere")).prune([])).toEqual([]);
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
        JSON.stringify(kind ? { "neithly-studio": { kind } } : { dependencies: { vite: "8" } }),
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
