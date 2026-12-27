import { afterDeletion, type DeletedFile, deletedFile } from "./delete-file";
import { importPattern, importPatterns, readsImports } from "./move-imports";

// What deleting files does to the other files of a branch, for whoever deletes them: the console's
// explorer and the MCP server. What creating an element wrote in other files is taken out and saved
// with the deletion, all or none; what still names a file deleted is said for a person to see. The
// files are found as a move finds those that import it, by a search of the branch. A file it leaves
// with nothing of its own, a controller it took the last route from, is deleted with it, and what
// lists that file in turn (first pass of the staging test of 2026-12-13). The caller says how a
// branch is read, searched and formatted, and how large a deletion it takes.

/** The longest text a search takes (`repositorySearchSchema`). */
const MAX_QUERY = 200;
/** The searches and the reads made together: a folder has many files. */
const AT_ONCE = 8;

/** A line that still names the file deleted, from 1, with its text. */
export interface Mention {
  line: number;
  text: string;
}

/** A mention of a planned deletion: `line` is in the file as it is now. */
export interface PlannedMention extends Mention {
  /** The same line in the file as the deletion writes it, before it is formatted. */
  rewrittenLine: number;
}

/** A file as the branch shows it now: its text, and what it was read at. */
export interface ShownFile {
  text: string;
  base: string;
  baseSha: string | null;
}

/** How a branch is read, searched and formatted. What one of these throws stops the plan. */
export interface DeletionSource {
  /** The text of a file deleted, if it is there and is text. */
  text(path: string): Promise<string | undefined>;
  /** A file that may list one deleted; nothing for one that is not there or not text. */
  shown(path: string): Promise<ShownFile | undefined>;
  /** The files a search finds for a regular expression, and whether it read them all. */
  search(query: string): Promise<{ paths: readonly string[]; complete: boolean }>;
  format(path: string, text: string): Promise<string>;
}

/** What deleting files does, as {@link planDeletion} reads it. */
export interface PlannedDeletion {
  /** The files that listed it, without it, formatted: saved with the deletion. */
  rewrites: {
    path: string;
    content: string;
    base: string;
    baseSha: string | null;
    /** What is taken out of it, in words. */
    undone: string[];
  }[];
  /**
   * The files it leaves with nothing of their own, deleted with it: a controller it took the last
   * route from. What is taken out of each, in words.
   */
  deletes: { path: string; undone: string[] }[];
  /** The files that still name one of those deleted, and where. */
  mentions: { path: string; lines: PlannedMention[] }[];
  /** Whether the search read every file of the branch. */
  complete: boolean;
}

/** A file that lists one deleted, read once, with its text as the deletions so far leave it. */
interface Lister {
  /** As read; nothing for one that is not there. */
  shown: ShownFile | undefined;
  text: string;
  undone: string[];
  /** The files deleted it was found for: the lines that still name them are said. */
  of: DeletedFile[];
}

/** `work` on each item, a few together, the results in their order. */
async function eachOf<T, R>(items: readonly T[], work: (item: T) => Promise<R>) {
  const done: R[] = [];
  for (let at = 0; at < items.length; at += AT_ONCE) {
    done.push(...(await Promise.all(items.slice(at, at + AT_ONCE).map(work))));
  }
  return done;
}

/**
 * Its names as words, for a file read through a module that exports them too (a table through
 * `@repo/db`): they are names of code, which a regular expression reads as they are.
 */
const namesPattern = ({ via, names }: DeletedFile) =>
  via.length > 0 && names.length > 0 ? [`\\b(?:${names.join("|")})\\b`] : [];

/**
 * The files of the branch that may list one of `deleted`: those that import it (by a search for
 * its name in quotes), or read its names through a module that exports them too.
 */
async function listersOf(source: DeletionSource, deleted: readonly DeletedFile[]) {
  const queries = [
    ...importPatterns(
      deleted.map(({ path }) => path),
      MAX_QUERY,
    ),
    ...deleted.flatMap(namesPattern),
  ];
  const results = await eachOf(queries, async (query) =>
    query.length > MAX_QUERY ? { paths: [], complete: false } : source.search(query),
  );
  return {
    paths: [...new Set(results.flatMap((result) => result.paths))].filter(readsImports).toSorted(),
    complete: results.every((result) => result.complete),
  };
}

/** Whether a text may list a file, as the search of {@link listersOf} for that one would say. */
function mayList(deleted: DeletedFile) {
  const patterns = [importPattern(deleted.path), ...namesPattern(deleted)];
  const tests = patterns.map((pattern) => new RegExp(pattern));
  return (text: string) => tests.some((test) => test.test(text));
}

/**
 * What deleting `files` does to the other files of the branch: the files that list them, each read
 * once, and what taking them out leaves with nothing of its own, deleted with them in turn.
 */
export async function planDeletion(
  source: DeletionSource,
  files: readonly string[],
): Promise<PlannedDeletion> {
  let queue = await eachOf(files, async (file) =>
    // What a file that is no code exports is not read: it has no name.
    deletedFile(file, readsImports(file) ? await source.text(file) : ""),
  );
  const gone = new Set(files);
  const listers = new Map<string, Lister>();
  const deletes: PlannedDeletion["deletes"] = [];
  let complete = true;
  while (queue.length > 0) {
    const wave = queue.map((deleted) => ({ deleted, listedIn: mayList(deleted) }));
    const search = await listersOf(source, queue);
    queue = [];
    complete &&= search.complete;
    const paths = search.paths.filter((candidate) => !gone.has(candidate));
    const unread = paths.filter((candidate) => !listers.has(candidate));
    const read = await eachOf(unread, async (candidate) => ({
      path: candidate,
      shown: await source.shown(candidate),
    }));
    for (const { path: file, shown } of read) {
      listers.set(file, { shown, text: shown?.text ?? "", undone: [], of: [] });
    }
    for (const file of paths) {
      const lister = listers.get(file)!;
      if (!lister.shown) continue;
      for (const { deleted, listedIn } of wave) {
        if (!listedIn(lister.shown.text)) continue;
        const after = afterDeletion(file, lister.text, deleted);
        lister.text = after.text;
        lister.undone.push(...after.undone);
        lister.of.push(deleted);
        if (after.emptied) {
          gone.add(file);
          deletes.push({ path: file, undone: lister.undone });
          queue.push(deletedFile(file, after.text));
          break;
        }
      }
    }
  }

  const rewrites: PlannedDeletion["rewrites"] = [];
  const mentions: PlannedDeletion["mentions"] = [];
  for (const [file, lister] of [...listers].toSorted(([a], [b]) => a.localeCompare(b))) {
    if (!lister.shown || gone.has(file)) continue;
    const shown = lister.shown.text;
    // Numbered as the file is now: that is the text a line of the dialog opens.
    const said = new Map<number, PlannedMention>();
    for (const deleted of lister.of) {
      for (const mention of afterDeletion(file, lister.text, deleted).mentions) {
        const line = lineBefore(shown, lister.text, mention.line);
        said.set(line, { ...mention, line, rewrittenLine: mention.line });
      }
    }
    if (lister.text !== shown) {
      const content = await source.format(file, lister.text);
      const { base, baseSha } = lister.shown;
      rewrites.push({ path: file, content, base, baseSha, undone: lister.undone });
    }
    const lines = [...said.values()].toSorted((a, b) => a.line - b.line);
    if (lines.length > 0) mentions.push({ path: file, lines });
  }
  return { rewrites, deletes, mentions, complete };
}

/**
 * The line of `before` that line `line` of `after` comes from, `after` being `before` with lines
 * taken out (and some changed in place): the lines are walked in order, the same line matched to
 * the next one of `before` that is the same, a changed one to where the walk is.
 */
function lineBefore(before: string, after: string, line: number) {
  const old = before.split("\n");
  const now = after.split("\n");
  let at = 0;
  for (let index = 0; index < line - 1 && index < now.length; index += 1) {
    const same = old.indexOf(now[index]!, at);
    at = (same === -1 ? at : same) + 1;
  }
  const same = old.indexOf(now[line - 1] ?? "", at);
  return (same === -1 ? at : same) + 1;
}
