import type { DraftsDraftsItem } from "#src/api/generated/api.schemas";

/**
 * Whether giving up the draft of `path` undoes the creation of an element: the file is new, and
 * not the half of a move. A move saves the new path and the deletion of the old one in the same
 * call, so they share their `updatedAt`; what it rewrote in the files that import it names the
 * new path on purpose, and taking the new file out of them would break the imports it renamed.
 */
export function undoesCreation(drafts: readonly DraftsDraftsItem[], path: string) {
  const draft = drafts.find((candidate) => candidate.path === path);
  if (draft?.kind !== "added") return false;
  return !drafts.some((other) => other.kind === "deleted" && other.updatedAt === draft.updatedAt);
}
