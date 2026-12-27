import { filesOf, PUBLIC_FILE, relativeImports, sharedImports } from "@repo/extensions/sharing";
import { z } from "zod";

import { ExtensionError } from "#src/extension";

export type Files = Record<string, string>;

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** An extension shares a few functions: past this, its `public.ts` leads to something else. */
const MAX_FILES = 200;
export const MAX_BYTES = 1024 * 1024;

/**
 * Whether a path stays in the folder of the extension on every system: plain names only, since what
 * a release says is written on the machine of an author, where `\\` goes up a folder too on Windows.
 */
const isInside = (path: string) =>
  path.split("/").every((name) => /^[\w.-]+$/.test(name) && !name.endsWith("."));

/** `public.ts` and the files it leads to, read one by one: the rest of the extension stays there. */
export async function sharedFiles(
  read: (path: string) => Promise<string | undefined>,
): Promise<Files> {
  const files: Files = {};
  const waiting: string[][] = [[PUBLIC_FILE]];
  // Grows as it is read.
  for (const paths of waiting) {
    for (const path of paths) {
      if (files[path] !== undefined) break;
      if (!isInside(path)) {
        throw new ExtensionError(
          `The extension leads to ${JSON.stringify(path)}, which is not a file of its own`,
        );
      }
      const text = await read(path);
      if (text === undefined) continue;
      files[path] = text;
      if (Object.keys(files).length > MAX_FILES) {
        throw new ExtensionError(`${PUBLIC_FILE} leads to more than ${MAX_FILES} files`);
      }
      waiting.push(...relativeImports(text).map((each) => filesOf(path, each)));
      break;
    }
  }
  return files;
}

export const isSource = (path: string) => /\.tsx?$/.test(path);

/** What the files of an extension take from the others, by extension: the names, where. */
export function importsIn(files: Files) {
  const found = new Map<string, { path: string; names: string[] }[]>();
  for (const [path, text] of Object.entries(files)) {
    if (!isSource(path)) continue;
    for (const { id, names } of sharedImports(text)) {
      found.set(id, [...(found.get(id) ?? []), { path, names }]);
    }
  }
  return found;
}

/** The ranges `extension.json` gives, by extension. */
export function rangesIn(files: Files) {
  const relation = z.object({ extension: z.string(), range: z.string().optional() });
  let manifest: { requires?: unknown; integrates?: unknown } = {};
  try {
    manifest = JSON.parse(files["extension.json"] ?? "{}");
  } catch {
    // `check` says it.
  }
  const listed = [manifest.requires, manifest.integrates].flatMap((list) =>
    Array.isArray(list) ? list.flatMap((each) => relation.safeParse(each).data ?? []) : [],
  );
  return new Map(listed.map(({ extension, range }) => [extension, range]));
}

/** The packages the author installs: a scoped one of npm is no extension. */
export function npmPackagesIn(files: Files) {
  try {
    const { dependencies, devDependencies }: Record<string, Record<string, string> | undefined> =
      JSON.parse(files["package.json"] ?? "{}");
    return new Set(Object.keys({ ...dependencies, ...devDependencies }));
  } catch {
    return new Set<string>();
  }
}
