import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { indexProject, isIndexSource } from "@repo/element-index";
import { asksApiKey } from "@repo/environment-reader";

/** Folders that hold no code of the project. */
const SKIPPED = new Set(["node_modules", ".git", "dist", "build", ".turbo"]);

/** The code to deploy, as the working tree holds it. */
export interface Code {
  /** The text of `apps/<slug>/.env.example`, by slug; an application without one is not there. */
  examples: Map<string, string>;
  /** The text of `nocode.extensions.json`, null when the project has none. */
  lock: string | null;
  /** The slugs of the applications with a route that asks their key. */
  keyed: Set<string>;
  /** The versions of workflows its files declare: `slug@version`, every application together. */
  versions: Set<string>;
}

async function walk(root: string, folder: string, into: string[]) {
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    if (SKIPPED.has(entry.name)) continue;
    const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) {
      await walk(root, path, into);
    } else if (entry.isFile() && isIndexSource(path)) {
      into.push(path);
    }
  }
}

/**
 * Reads what a deployment would bring: the `.env.example` of each application, and the workflows,
 * with their versions, of the files of `apps/` (an old version kept beside the new one counts: it
 * is what keeps its runs alive, ADR 0022). Reads files, runs nothing.
 */
export async function readCode(root: string): Promise<Code> {
  const examples = new Map<string, string>();
  const keyed = new Set<string>();
  let lock: string | null = null;
  try {
    lock = await readFile(join(root, "nocode.extensions.json"), "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const paths: string[] = [];
  let apps: string[];
  try {
    apps = (await readdir(join(root, "apps"), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !SKIPPED.has(entry.name))
      .map((entry) => entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return { examples, lock, keyed, versions: new Set() };
    throw error;
  }
  for (const app of apps) {
    try {
      examples.set(app, await readFile(join(root, "apps", app, ".env.example"), "utf-8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await walk(root, `apps/${app}`, paths);
  }
  const files = await Promise.all(
    paths.map(async (path) => ({ path, text: await readFile(join(root, path), "utf-8") })),
  );
  for (const { path, text } of files) {
    if (path.endsWith(".controller.ts") && asksApiKey(text)) keyed.add(path.split("/")[1]!);
  }
  const versions = new Set<string>();
  for (const element of indexProject(files).elements) {
    if (element.kind === "workflow" && element.slug !== undefined) {
      versions.add(`${element.slug}@${element.version}`);
    }
  }
  return { examples, lock, keyed, versions };
}

/**
 * The files the index reads, with their text, from a folder of the working tree (the whole of it
 * with `""`). Paths are relative to `root`, slash-separated.
 */
export async function readSources(root: string, folder = "") {
  const paths: string[] = [];
  await walk(root, folder, paths);
  return Promise.all(
    paths.map(async (path) => ({ path, text: await readFile(join(root, path), "utf-8") })),
  );
}
