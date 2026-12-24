import {
  controllerFilesOf,
  type FileMove,
  importPattern,
  importsAfterMove,
  isEngineModule,
  modulePathOf,
  readsImports,
  reregisterMovedFile,
} from "@repo/element-index";
import { MAX_REWRITES } from "@repo/schemas";

import { formatRepositoryFile, searchRepository } from "#src/api/generated/api";
import { readShown, settledFile, sourceOf } from "#src/components/new-element";
import { i18n } from "#src/i18n/i18n";
import { folderOf } from "#src/lib/editor/files";

// The imports a file moved from the explorer breaks, named again at its new place (F-deplacer):
// the files that import it, found by a search of the branch, and its own imports, seen from its
// new folder. The API saves them with the move, all or none.

/** The longest text a search takes (`repositorySearchSchema`). */
const MAX_QUERY = 200;

/**
 * A move the editor refuses before it asks the tool, said as the tool's refusals are: the message
 * of an error with a status is what `errorMessage` says.
 */
export class MoveRefused extends Error {
  readonly status = 409;
}

/**
 * The code that may import the file moved: the files of the branch, as the editor shows them, with
 * a line where a quoted module ends with its name. Not `complete` when the search did not read
 * them all (too many lines, a file too large, out of time) or did not answer: the move goes on,
 * and the notice says that imports of the old path may be left.
 */
export async function importersOf(projectId: string, branch: string, move: FileMove) {
  const query = importPattern(move.from);
  if (query.length > MAX_QUERY) return { paths: [], complete: false };
  try {
    const found = await searchRepository(projectId, {
      branch,
      query,
      regex: true,
      caseSensitive: true,
      wholeWord: false,
    });
    return {
      paths: found.files
        .map((file) => file.path)
        .filter((path) => readsImports(path) && path !== move.from && path !== move.to),
      complete: !found.truncated && !found.partial && !found.timedOut,
    };
  } catch {
    return { paths: [], complete: false };
  }
}

/**
 * The text formatted as the project formats its files, as a new element is: a module named again
 * may now be too long for its line. One the formatter refuses keeps its text as it is.
 */
async function formatted(projectId: string, branch: string, path: string, text: string) {
  // The formatter takes TypeScript files only (`formatFileSchema`).
  if (!path.endsWith(".ts")) return text;
  try {
    return (await formatRepositoryFile(projectId, { branch, path, content: text })).content;
  } catch {
    return text;
  }
}

/**
 * The files among `paths` whose imports name the file moved, named again at its new place, each
 * from what it was read at; and how many imports that changes. Read once what their panes save
 * has landed: a save landing after the move would write over it.
 */
export async function importRewrites(
  projectId: string,
  branch: string,
  paths: readonly string[],
  move: FileMove,
) {
  const read = await Promise.all(
    paths.map(async (path) => ({ path, settled: await settledFile(projectId, branch, path) })),
  );
  const changed: { path: string; text: string; base: string; baseSha: string | null }[] = [];
  let imports = 0;
  for (const { path, settled } of read) {
    if ("failure" in settled) {
      throw new MoveRefused(i18n.t("editor:drafts.unsaved", { file: path }));
    }
    // A file a draft deletes, or no text: nothing to name again.
    if (!settled.shown) continue;
    const after = importsAfterMove(path, settled.shown.text, move);
    if (after.rewritten === 0) continue;
    imports += after.rewritten;
    const { base, baseSha } = settled.shown;
    changed.push({ path, text: after.text, base, baseSha });
  }
  if (changed.length > MAX_REWRITES) {
    throw new MoveRefused(
      i18n.t("editor:move.tooMany", { count: changed.length, most: MAX_REWRITES }),
    );
  }
  const rewrites = await Promise.all(
    changed.map(async ({ path, text, base, baseSha }) => ({
      path,
      content: await formatted(projectId, branch, path, text),
      base,
      baseSha,
    })),
  );
  return { rewrites, imports };
}

/**
 * The text of the file moved with its own imports seen from its new folder, and how many changed;
 * none when none did, or it is no code. Read when the move runs, after what its pane saves.
 */
export async function ownRewrite(projectId: string, branch: string, move: FileMove) {
  if (!readsImports(move.from)) return undefined;
  const shown = await readShown(projectId, branch, move.from);
  if (!shown) return undefined;
  const after = importsAfterMove(move.from, shown.text, move);
  if (after.rewritten === 0) return undefined;
  return {
    content: await formatted(projectId, branch, move.to, after.text),
    imports: after.rewritten,
  };
}

/** A rewrite the move saves with it: the text, and what it was read from (a new file: its head). */
type Rewrite = Awaited<ReturnType<typeof importRewrites>>["rewrites"][number];

/**
 * The module nearest a folder, from it up to the source of its application: the module named
 * after a folder, `app.module.ts` at the source; never the module of the engine. As the nearest
 * module of a new element is found, but by the files a move may read, not by the trees.
 */
async function nearestModuleOf(projectId: string, branch: string, folder: string) {
  const root = sourceOf(folder);
  if (root === undefined) return undefined;
  for (let at = folder; ; at = folderOf(at)) {
    const path = at === root ? `${root}/app.module.ts` : modulePathOf(at);
    const settled = isEngineModule(path) ? undefined : await settledFile(projectId, branch, path);
    if (settled && "shown" in settled && settled.shown) return { path, shown: settled.shown };
    if (at === root) return undefined;
  }
}

/**
 * What a file moved to the folder of another module changes in the modules (R20): the module that
 * listed it, found among the files that import it, lists it no more, the module nearest its new
 * folder lists it, and the routes of the controllers that run it follow, in a controller of that
 * module that is made when it has none. Read from the texts `rewrites` already gave the importers,
 * which name the file at its new path; the same list with those files written again, and the
 * files this adds: saved with the move, all or none.
 */
export async function registrationRewrites(
  projectId: string,
  branch: string,
  move: FileMove,
  importers: readonly string[],
  rewrites: readonly Rewrite[],
): Promise<Rewrite[]> {
  if (!move.to.endsWith(".ts") || move.from === move.to) return [...rewrites];
  const target = await nearestModuleOf(projectId, branch, folderOf(move.to));
  if (!target) return [...rewrites];
  const byPath = new Map(rewrites.map((rewrite) => [rewrite.path, rewrite]));
  let toText = byPath.get(target.path)?.content ?? target.shown.text;
  const written = new Map<string, Rewrite>();
  const take = async (path: string, text: string, base: string, baseSha: string | null) =>
    written.set(path, {
      path,
      content: await formatted(projectId, branch, path, text),
      base,
      baseSha,
    });
  for (const path of importers) {
    const old = byPath.get(path);
    if (!path.endsWith(".module.ts") || path === target.path || !old) continue;
    const from = { path, text: old.content };
    const controllers: { path: string; text: string }[] = [];
    for (const file of controllerFilesOf(from)) {
      const text = byPath.get(file)?.content ?? (await readShown(projectId, branch, file))?.text;
      if (text !== undefined) controllers.push({ path: file, text });
    }
    const made = reregisterMovedFile(
      move.to,
      from,
      { path: target.path, text: toText },
      controllers,
    );
    if (!made) continue;
    for (const file of made.files) {
      if (file.path === target.path) {
        toText = file.text;
        continue;
      }
      const read =
        byPath.get(file.path) ??
        (file.added ? undefined : await readShown(projectId, branch, file.path));
      // A controller made for the routes starts from the head the target was read at.
      await take(
        file.path,
        file.text,
        read?.base ?? target.shown.base,
        file.added ? null : (read?.baseSha ?? null),
      );
    }
  }
  if (toText !== (byPath.get(target.path)?.content ?? target.shown.text)) {
    const { base, baseSha } = byPath.get(target.path) ?? target.shown;
    await take(target.path, toText, base, baseSha);
  }
  const all = [...rewrites.filter((rewrite) => !written.has(rewrite.path)), ...written.values()];
  // The modules and the controller made come on top of the importers already counted.
  if (all.length > MAX_REWRITES) {
    throw new MoveRefused(i18n.t("editor:move.tooMany", { count: all.length, most: MAX_REWRITES }));
  }
  return all;
}
