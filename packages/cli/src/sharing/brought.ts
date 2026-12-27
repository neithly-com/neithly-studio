import { execFile } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { PUBLIC_FILE } from "@repo/extensions/sharing";

import { ExtensionError } from "#src/extension";

import { type Files, messageOf, sharedFiles } from "./shared-files";

/**
 * `neithly-studio extension add <owner/name>` (ADR 0109): what another extension shares, brought
 * beside the one being written so that the editor completes it, and what `check` says of it later.
 * It stays out of git, in `.neithly`: `extension.json` keeps the version, from which `add` alone
 * brings the same back.
 */
const FOLDER = ".neithly";
const SOURCES = `${FOLDER}/extensions`;
const TYPES = `${FOLDER}/types`;

/** What `add` brought of an extension before: its version and its files. */
export async function broughtOf(folder: string, id: string) {
  const root = join(folder, SOURCES, id);
  try {
    const { version }: { version: string } = JSON.parse(
      await readFile(join(root, "extension.json"), "utf8"),
    );
    const files = await sharedFiles((path) =>
      readFile(join(root, path), "utf8").catch(() => undefined),
    );
    return { version, files };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** The extensions `add` brought, by id. */
export async function broughtIds(folder: string) {
  const ids: string[] = [];
  for (const owner of await readdir(join(folder, SOURCES)).catch(() => [])) {
    for (const name of await readdir(join(folder, SOURCES, owner))) ids.push(`${owner}/${name}`);
  }
  return ids.toSorted();
}

/** The version of each extension `add` brought: what the author writes against. */
export async function broughtVersions(folder: string): Promise<Record<string, string>> {
  const versions: Record<string, string> = {};
  for (const id of await broughtIds(folder)) {
    const brought = await broughtOf(folder, id);
    if (brought) versions[id] = brought.version;
  }
  return versions;
}

/** The compiler of the author: the command has none, so that it stays one small file. */
export function compilerOf(folder: string) {
  try {
    return createRequire(join(folder, "package.json")).resolve("typescript/package.json");
  } catch {
    throw new ExtensionError(
      `TypeScript is not installed in ${folder}: run npm install there first`,
    );
  }
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Writes the sources and their types. The types are what the editor and `tsc` read: the sources of
 * another extension have settings and packages of their own, and would be checked with those of the
 * author's. The sources are what a test runs.
 */
export async function bring(folder: string, id: string, version: string, files: Files) {
  const compiler = join(dirname(compilerOf(folder)), "bin", "tsc");
  const sources = join(folder, SOURCES, id);
  const types = join(folder, TYPES, id);
  await rm(sources, { recursive: true, force: true });
  await rm(types, { recursive: true, force: true });
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(sources, path)), { recursive: true });
    // The SDK under the name an author installs it by.
    const own = text.replaceAll(/(["'])@repo\/extension-sdk(?=["'/])/g, "$1@neithly-com/sdk");
    await writeFile(join(sources, path), own);
  }
  await writeFile(join(folder, FOLDER, ".gitignore"), "*\n");
  const config = join(sources, "tsconfig.json");
  const compilerOptions = {
    target: "es2024",
    module: "preserve",
    moduleResolution: "bundler",
    strict: true,
    // Its own packages may be missing here: what it shares is still said.
    noCheck: true,
    skipLibCheck: true,
    declaration: true,
    emitDeclarationOnly: true,
    types: [],
    rootDir: ".",
    outDir: types,
  };
  await writeFile(config, json({ compilerOptions, files: [PUBLIC_FILE] }));
  try {
    await promisify(execFile)(process.execPath, [compiler, "-p", config], { cwd: folder });
  } catch (error) {
    const told = error instanceof Error && "stdout" in error && Boolean(error.stdout);
    if (!told) {
      // Left there, a copy without its types would pass for one brought.
      await rm(sources, { recursive: true, force: true });
      throw new ExtensionError(`The types of ${id} cannot be written: ${messageOf(error)}`);
    }
    // It leaves out a file one of whose types has no name to be written with (TS2883): its source
    // stands for its types.
    for (const path of Object.keys(files)) {
      const typed = path.replace(/\.ts$/, ".d.ts");
      if (await readFile(join(types, typed)).catch(() => undefined)) continue;
      await mkdir(dirname(join(types, path)), { recursive: true });
      const isPublic = path === PUBLIC_FILE;
      await copyFile(join(sources, path), join(types, isPublic ? "public-source.ts" : path));
      if (isPublic) await writeFile(join(types, typed), 'export * from "./public-source";\n');
    }
  }
  await writeFile(join(sources, "extension.json"), json({ id, version }));
}

/** Tells the editor, Node and the tests of the author where what was brought is. */
export async function declare(folder: string) {
  const ids = await broughtIds(folder);
  await writeFile(
    join(folder, FOLDER, "extensions.d.ts"),
    [
      "// Written by `neithly-studio extension add`: what `optional` gives, by name.",
      'import "@neithly-com/sdk";',
      "",
      'declare module "@neithly-com/sdk" {',
      "  interface Extensions {",
      ...ids.map((id) => `    "#extensions/${id}": typeof import("#extensions/${id}");`),
      "  }",
      "}",
      "",
    ].join("\n"),
  );
  const packagePath = join(folder, "package.json");
  const manifest: {
    imports?: Record<string, unknown>;
  } = JSON.parse(await readFile(packagePath, "utf8"));
  const where = { types: `./${TYPES}/*/public.d.ts`, default: `./${SOURCES}/*/public.ts` };
  if (JSON.stringify(manifest.imports?.["#extensions/*"]) !== JSON.stringify(where)) {
    manifest.imports = { ...manifest.imports, "#extensions/*": where };
    await writeFile(packagePath, json(manifest));
  }
  const declarations = join(folder, "neithly.d.ts");
  const own = await readFile(declarations, "utf8").catch(() => "");
  if (!own.includes(`${FOLDER}/extensions.d.ts`)) {
    const reference = `/// <reference path="./${FOLDER}/extensions.d.ts" />\n`;
    await writeFile(declarations, own === "" ? reference : `${reference}\n${own}`);
  }
}
