import { isIndexSource } from "./routes";

/** A draft as the index takes it: the text it saves, or null where it deletes the file. */
export interface DraftSource {
  path: string;
  text: string | null;
}

/**
 * The most a draft may weigh for the index to read it: as the files of a commit, which it reads up
 * to the same size. A larger one is left out, the file staying as the commit has it.
 */
export const MAX_DRAFT_BYTES = 512 * 1024;

/**
 * The files the index reads, with the drafts of the branch over them: a draft replaces its file or
 * adds it, a deleted one removes it. A draft the index does not read (another kind of file), or
 * one that is too large, changes nothing; so does one whose text is not a string. Never throws:
 * what cannot be read is the commit's.
 */
export function overlayDrafts(
  files: readonly { path: string; text: string }[],
  drafts: readonly DraftSource[],
) {
  const byPath = new Map(files.map((file) => [file.path, file.text]));
  for (const { path, text } of drafts) {
    if (!isIndexSource(path)) continue;
    if (text === null) {
      byPath.delete(path);
    } else if (
      typeof text === "string" &&
      new TextEncoder().encode(text).length <= MAX_DRAFT_BYTES
    ) {
      byPath.set(path, text);
    }
  }
  return [...byPath].map(([path, text]) => ({ path, text }));
}
