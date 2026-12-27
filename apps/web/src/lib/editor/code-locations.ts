import type { TextChange } from "@repo/element-index";

import type { Position, Range } from "#src/lib/editor/completion-items";
import { ROOT } from "#src/lib/editor/language-server";

// What the language server answers about places in the code (ADR 0019): definitions, references,
// and the edits of a rename, read into paths of the branch and plain changes of text.

/** A place in a file of the branch: its path, and where in it, as the protocol counts. */
export interface CodeLocation {
  path: string;
  range: Range;
}

type Location = { uri: string; range: Range };
type LocationLink = { targetUri: string; targetRange: Range; targetSelectionRange: Range };

/** A file the server names, as a path of the branch; undefined for one outside it. */
export function pathOfUri(uri: string): string | undefined {
  if (!uri.startsWith(ROOT)) return undefined;
  const path = decodeURIComponent(uri.slice(ROOT.length));
  return path === "" ? undefined : path;
}

/** Whether a path is a file of the repository: not what an install brings (`node_modules`). */
export const inRepository = (path: string) => !path.split("/").includes("node_modules");

/**
 * The places of an answer to `definition` or `references`: one, a list of them, or links (where a
 * definition is shown from its name). Those outside the branch come with their name only.
 */
export function locationsOf(answer: Location | Location[] | LocationLink[] | null | undefined): {
  inside: CodeLocation[];
  outside: string[];
} {
  const list: (Location | LocationLink)[] =
    answer === null || answer === undefined ? [] : Array.isArray(answer) ? answer : [answer];
  const inside: CodeLocation[] = [];
  const outside: string[] = [];
  for (const item of list) {
    const uri = "targetUri" in item ? item.targetUri : item.uri;
    const range = "targetUri" in item ? item.targetSelectionRange : item.range;
    const path = pathOfUri(uri);
    if (path !== undefined && inRepository(path)) inside.push({ path, range });
    else outside.push(path ?? uri);
  }
  return { inside, outside };
}

export interface TextEdit {
  range: Range;
  newText: string;
}

type WorkspaceEdit = {
  changes?: Record<string, TextEdit[]>;
  documentChanges?: ({ textDocument: { uri: string }; edits: TextEdit[] } | { kind: string })[];
};

/**
 * The edits of a rename, by path of the branch. Undefined when the server would also create,
 * rename or delete a file, or change one outside the branch: the editor does not do it.
 */
export function editsByPath(edit: WorkspaceEdit | null | undefined) {
  if (!edit) return undefined;
  const byUri = new Map<string, TextEdit[]>();
  for (const [uri, edits] of Object.entries(edit.changes ?? {})) byUri.set(uri, edits);
  for (const change of edit.documentChanges ?? []) {
    if (!("textDocument" in change)) return undefined;
    byUri.set(change.textDocument.uri, [
      ...(byUri.get(change.textDocument.uri) ?? []),
      ...change.edits,
    ]);
  }
  const byPath = new Map<string, TextEdit[]>();
  for (const [uri, edits] of byUri) {
    const path = pathOfUri(uri);
    if (path === undefined || !inRepository(path)) return undefined;
    if (edits.length > 0) byPath.set(path, edits);
  }
  return byPath;
}

/** The line breaks of the protocol: CRLF, CR and LF. Characters are UTF-16 units, as in JS. */
const BREAK = /\r\n|\r|\n/g;

/** The position of an offset of a text, as the language server counts it. */
export function positionIn(text: string, offset: number): Position {
  const end = Math.max(0, Math.min(offset, text.length));
  let line = 0;
  let start = 0;
  for (const match of text.matchAll(BREAK)) {
    const next = match.index + match[0].length;
    if (next > end) break;
    line += 1;
    start = next;
  }
  return { line, character: end - start };
}

/** The offset of a position: past the end of its line, that end; past the text, its end. */
export function offsetIn(text: string, position: Position): number {
  let line = 0;
  let start = 0;
  for (const match of text.matchAll(BREAK)) {
    if (line === position.line) return Math.min(start + position.character, match.index);
    line += 1;
    start = match.index + match[0].length;
  }
  return line === position.line ? Math.min(start + position.character, text.length) : text.length;
}

/** The text of a range of a text. */
export const textAt = (text: string, range: Range) =>
  text.slice(offsetIn(text, range.start), offsetIn(text, range.end));

/** The edits of the language server as changes of the text they are about. */
export const changesOf = (text: string, edits: readonly TextEdit[]): TextChange[] =>
  edits.map(({ range, newText }) => ({
    from: offsetIn(text, range.start),
    to: offsetIn(text, range.end),
    insert: newText,
  }));

/** A name TypeScript can have: what a rename may write. */
export const isIdentifier = (name: string) => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name);
