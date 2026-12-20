import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";

import { type AppKind, kindOfManifest, type Tool } from "@repo/extensions";

import { runCommand } from "#src/command";

/** The platform a tool is downloaded for: `linux-x64`, `darwin-arm64`… */
export const PLATFORM = `${process.platform}-${process.arch}`;

/** Gets the bytes of an archive. Tests serve their own. */
export type Download = (url: string) => Promise<Buffer>;

const download: Download = async (url) => {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(10 * 60_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};

/** Left in the folder of a tool once it is whole: a folder without it is an install cut short. */
const DONE = ".installed";

/**
 * The tools the kinds of the extensions need (ADR 0032), out of the tool's image: each is
 * downloaded on first need into `dir`, under its name and version, checked by its SHA-256, and
 * kept for every project. A guest's language costs nothing to an instance that runs none.
 */
export class Toolchains {
  private readonly installing = new Map<string, Promise<string>>();

  constructor(
    private readonly dir: string,
    private readonly get: Download = download,
    private readonly platform: string = PLATFORM,
  ) {}

  /**
   * The environment the commands of `tools` run with: their programs first on the PATH, and the
   * variables they ask for. Each one missing is installed first, said on `say`. A tool with no
   * download for this platform is left to the PATH of the machine.
   */
  async environment(tools: readonly Tool[], path: string, say?: (line: string) => void) {
    const bins: string[] = [];
    const env: Record<string, string> = {};
    for (const tool of tools) {
      const target = tool.downloads[this.platform];
      if (!target) continue;
      bins.push(join(await this.ensure(tool, say), target.bin));
      Object.assign(env, tool.env);
    }
    return bins.length === 0 ? env : { ...env, PATH: [...bins, path].join(delimiter) };
  }

  /** The folder of `tool`, installed once even when several jobs ask for it at once. */
  private ensure(tool: Tool, say?: (line: string) => void) {
    const folder = join(this.dir, tool.name, `${tool.version}-${this.platform}`);
    if (existsSync(join(folder, DONE))) return Promise.resolve(folder);
    let pending = this.installing.get(folder);
    if (!pending) {
      pending = this.install(tool, folder, say).finally(() => this.installing.delete(folder));
      this.installing.set(folder, pending);
    }
    return pending;
  }

  private async install(tool: Tool, folder: string, say?: (line: string) => void) {
    const target = tool.downloads[this.platform]!;
    say?.(`Installing ${tool.name} ${tool.version}…\n`);
    const archive = await this.get(target.url);
    const sha256 = createHash("sha256").update(archive).digest("hex");
    if (sha256 !== target.sha256) {
      throw new Error(
        `The archive of ${tool.name} ${tool.version} is not the one its extension names ` +
          `(SHA-256 ${sha256}): it is not installed`,
      );
    }
    // Unpacked beside its place, then moved there whole: a folder in place is a tool installed.
    const parent = join(this.dir, tool.name);
    await mkdir(parent, { recursive: true });
    const work = join(parent, `.${randomUUID()}`);
    await mkdir(work);
    try {
      await writeFile(join(work, "archive.tar.gz"), archive);
      const unpacked = join(work, "unpacked");
      await mkdir(unpacked);
      await runCommand("tar", ["-xzf", join(work, "archive.tar.gz"), "-C", unpacked], {
        cwd: work,
        timeoutMs: 5 * 60_000,
      });
      if (!existsSync(join(unpacked, target.bin))) {
        throw new Error(`The archive of ${tool.name} ${tool.version} has no ${target.bin}`);
      }
      await writeFile(join(unpacked, DONE), `${tool.name} ${tool.version} ${sha256}\n`);
      await rm(folder, { recursive: true, force: true });
      await rename(unpacked, folder);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
    say?.(`${tool.name} ${tool.version} installed\n`);
    return folder;
  }
}

/**
 * The tools the applications of a checkout need: those of the kind of each folder of its `apps/`,
 * once each, in the order they come.
 */
export async function toolsOf(checkout: string, kinds: readonly AppKind[]): Promise<Tool[]> {
  const tools = new Map<string, Tool>();
  let folders: string[];
  try {
    folders = (await readdir(join(checkout, "apps"), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
  for (const folder of folders) {
    const kind = await kindOfFolder(join(checkout, "apps", folder), kinds);
    for (const tool of kind?.toolchain ?? []) {
      tools.set(`${tool.name}@${tool.version}`, tool);
    }
  }
  return [...tools.values()];
}

/** The kind of the application in `folder`, as its `package.json` says it: none without one. */
export async function kindOfFolder(folder: string, kinds: readonly AppKind[]) {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(join(folder, "package.json"), "utf8"));
  } catch {
    return undefined;
  }
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    return undefined;
  }
  return kindOfManifest(manifest as Record<string, unknown>, kinds);
}
