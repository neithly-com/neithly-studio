import { withoutAnsi } from "#src/lib/ansi";

/** A line that reports an error, as pnpm, turbo, tsc, Rspack and Node write them. */
const ERROR = /\b(error|fatal)\b|✘|✗|cannot |not found/i;

/** A code of an error, of Node or of pnpm: capitals only, or « eslint » would be one. */
const CODE = /ERR_|\bE[A-Z]{4,}\b/;

/** A rule oxlint holds as an error, which no word says: its warnings start with `!` or `⚠`. */
const RULE = /^[×x] [\w-]+\([\w/-]+\): /;

/** Where oxlint found it, on the next line. */
const FOUND_AT = /^[,╭][-─]\[(.+:\d+:\d+)\]$/;

/**
 * What a linter writes of a warning, and the code a report quotes, with its marks and its advice:
 * any of it may say « error » or « cannot » without being why.
 */
const ASIDE = /^([!⚠] |\d+ [|│]|[:·]|help: )/;

/** Lines that only say that something failed, not what. */
const EMPTY_HANDED =
  /ELIFECYCLE|run failed|command .*exited|compiled with .*error|compilation failed|^\S*:?\s*ERROR:?\s*$|Found \d+ errors?/i;

/** The task turbo writes before each line of its output: `api:build: `. */
const TASK = /^\S+:[\w:-]+: /;

/** What a bundler writes before its message. */
const MARK = /^(ERROR in )?(╰─▶\s*)?[×✘✗]\s*/;

/** The line of Rspack that only names the file: the reason is on the lines after it. */
const WHERE = /^ERROR in (\.{0,2}\/\S+)(?: [\d:-]+)?$/;

/** The folder a Dev is built in, on the machine of the tool: it says nothing to the reader. */
const WORKSPACE = /(?<=['"\s(]|^)\/[^\s'"]*?\/dev\/[ab]\//g;

/**
 * The line of the output of a failed step that says why, shown without opening its log. The first
 * that does: those after it mostly repeat that it failed. Null when none reads as an error.
 */
export function failureCause(output: string) {
  const lines = withoutAnsi(output)
    .split("\n")
    .map((line) => line.trim().replace(TASK, "").trim());
  // A rule of the linter first, wherever it is: no word tells it from what comes before.
  const rule = lines.findIndex((line) => RULE.test(line));
  if (rule !== -1) {
    const found = FOUND_AT.exec(lines[rule + 1] ?? "")?.[1];
    const what = said(lines[rule]!).replace(/^x /, "");
    return found === undefined ? what : `${found}: ${what}`;
  }
  for (const [at, line] of lines.entries()) {
    if (ASIDE.test(line) || EMPTY_HANDED.test(line)) continue;
    if (!(ERROR.test(line) || CODE.test(line))) continue;
    const file = WHERE.exec(line)?.[1];
    const reason = file === undefined ? line : `${file}: ${under(lines, at)}`;
    return said(reason).replace(WORKSPACE, "…/");
  }
  return null;
}

/** What Rspack says of a file: past the loader that only announces what it found. */
function under(lines: string[], at: number) {
  const next = said(lines[at + 1] ?? "");
  return next.endsWith(":") ? said(lines[at + 2] ?? "") : next;
}

/** A line without what a bundler writes before its message. */
const said = (line: string) => line.replace(/^ERROR in\s+/, "").replace(MARK, "");
