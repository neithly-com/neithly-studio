/**
 * The process that matches a search in the files of a branch for the executor (`runSearch`): a
 * regular expression of the user's can backtrack without end (`(a+)+$`), and only a process apart
 * can be stopped then. The executor, which serves every project, never matches one itself. One
 * search per process: it answers, then leaves.
 *
 * Its own Rspack entry (rspack.config.ts); from the sources Node runs it as it is, so it imports
 * only search.ts, which imports nothing.
 */
import type { ApartAnswer } from "#src/apart";
import { type SearchInput, type SearchOutput, searchFiles } from "#src/search";

process.once("message", (input: SearchInput) => {
  let answer: ApartAnswer<SearchOutput>;
  try {
    answer = { found: searchFiles(input) };
  } catch (error) {
    answer = { failed: error instanceof Error ? error.message : String(error) };
  }
  process.send?.(answer, undefined, {}, () => process.disconnect?.());
});
