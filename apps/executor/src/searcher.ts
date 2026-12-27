import { apartPath, runApart } from "#src/apart";
import type { SearchInput, SearchOutput } from "#src/search";

/** The process that matches: `search-worker.ts`, bundled as `dist/search-worker.js`. */
const WORKER = apartPath("search-worker").path;

/**
 * A search matched in a process apart (`search-worker.ts`), which has `timeoutMs` from its start
 * to answer: undefined when it did not, the process killed. A process per search: two projects
 * search at once, and one that runs out stops only its own.
 */
export function runSearch(input: SearchInput, timeoutMs: number, worker = WORKER) {
  return runApart<SearchOutput>(worker, input, timeoutMs);
}
