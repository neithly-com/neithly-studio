import { diffLines } from "#src/lib/editor/diff";

function countsOf(text: string) {
  const counts = new Map<string, number>();
  for (const line of text.split("\n")) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

/** Whether `theirs` has what `mine` changed in `original`: each line added, none of those removed. */
function carries(original: string, mine: string, theirs: string) {
  const lines = diffLines(original, mine);
  if (lines === null) return false;
  const inMine = countsOf(mine);
  const inTheirs = countsOf(theirs);
  return lines.every(({ kind, text }) => {
    if (kind === "same") return true;
    const there = inTheirs.get(text) ?? 0;
    const here = inMine.get(text) ?? 0;
    return kind === "added" ? there >= here : there <= here;
  });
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
