import { withoutAnsi } from "#src/lib/ansi";

/** A line that reports an error, as pnpm, turbo, tsc, Rspack and Node write them. */
const ERROR = /\b(error|fatal)\b|✘|✗|cannot |not found/i;

/** A code of an error, of Node or of pnpm: capitals only, or « eslint » would be one. */
const CODE = /ERR_|\bE[A-Z]{4,}\b/;

/** Lines that only say that something failed, not what. */
const EMPTY_HANDED =
  /ELIFECYCLE|run failed|command .*exited|compiled with .*error|compilation failed|^\S*:?\s*ERROR:?\s*$|Found \d+ errors?/i;

/** The task turbo writes before each line of its output: `api:build: `. */
const TASK = /^\S+:[\w:-]+: /;

/** What a bundler writes before its message. */
const MARK = /^(ERROR in )?[×✘✗]\s*/;

/** The folder a Dev is built in, on the machine of the tool: it says nothing to the reader. */
const WORKSPACE = /(?<=['"\s(]|^)\/[^\s'"]*?\/dev\/[ab]\//g;

/**
 * The line of the output of a failed step that says why, shown without opening its log. The first
 * that does: those after it mostly repeat that it failed. Null when none reads as an error.
 */
export function failureCause(output: string) {
  for (const raw of withoutAnsi(output).split("\n")) {
    const line = raw.trim().replace(TASK, "").trim();
    if (!(ERROR.test(line) || CODE.test(line)) || EMPTY_HANDED.test(line)) continue;
    return line
      .replace(/^ERROR in\s+/, "")
      .replace(MARK, "")
      .replace(WORKSPACE, "…/");
  }
  return null;
}
