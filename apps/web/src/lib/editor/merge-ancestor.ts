import { diffLines } from "#src/lib/editor/diff";

/**
 * Whether `theirs` has what `mine` changed in `original`: every line of `mine`, in its order, and
 * none of those removed here put back. Anything else is not sure enough: a move made here would
 * be taken for one that theirs has, and dropped.
 */
function carries(original: string, mine: string, theirs: string) {
  const here = diffLines(original, mine);
  const since = diffLines(mine, theirs);
  if (here === null || since === null) return false;
  const removed = new Set(here.flatMap((line) => (line.kind === "removed" ? [line.text] : [])));
  return since.every(
    ({ kind, text }) => kind === "same" || (kind === "added" && !removed.has(text)),
  );
}

/**
 * The text a merge of two drafts of a file starts from. A draft saved elsewhere was most often
 * written over this one, and has its changes: merged from this one, theirs is taken whole, with no
 * conflict on the lines both added. Else it was written without them (this draft was replaced):
 * merged from the committed file, so that neither side is dropped without a word.
 */
export function mergeAncestor(original: string, mine: string, theirs: string) {
  return carries(original, mine, theirs) ? mine : original;
}
