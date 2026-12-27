/**
 * A table of the console is drawn on the common base, `apps/web/src/components/table/` (#2398,
 * `docs/dev/interface.md`). This check fails on a table written by hand anywhere else: a JSX
 * `<table>`, `<thead>`, `<tbody>`, `<tfoot>`, `<tr>`, `<th>`, `<td>`, `<caption>` or `<colgroup>`,
 * or a `role="table"`, `"grid"` or `"treegrid"` set by hand.
 *
 * The files that still hold one are in `scripts/hand-made-tables.json`, each with its reason. The
 * list can only go down, like `scripts/code-limits.json`: a file not in it fails, and so does a
 * file in it that no longer holds a table (remove its entry) or that no longer exists. Never add
 * an entry: move the table onto the base.
 *
 * It reads the syntax tree and not the text, so a word in a string or a comment is not a table.
 * Tests are left out: they build what they need.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";

export type Exceptions = Record<string, string>;

const root = join(import.meta.dirname, "..");
const exceptionsFile = join(import.meta.dirname, "hand-made-tables.json");

const WHERE = "apps/web/src/";
const BASE = "apps/web/src/components/table/";
// What the base has no part for. A file on the base still writes `<thead>`, `<tbody>` and `<tr>`
// inside its `TableFrame` (they carry no style of their own), so those count only in a file that
// does not use the base.
const TAGS = new Set(["table", "th", "td", "caption", "colgroup"]);
const ROW_TAGS = new Set(["thead", "tbody", "tfoot", "tr"]);
const BASE_IMPORT = /from "#src\/components\/table\//;
const ROLES = new Set(["table", "grid", "treegrid"]);

export function isChecked(file: string) {
  return (
    file.startsWith(WHERE) &&
    !file.startsWith(BASE) &&
    file.endsWith(".tsx") &&
    !/\.(?:test|spec)\.tsx$/.test(file)
  );
}

// Parsing a file into a syntax tree is what costs: most files of the console hold no table, so a
// cheap look at the text comes first and only a file that may hold one is parsed. It never
// under-matches: it names every tag of `TAGS` and `ROW_TAGS` and the three roles (a tag is
// case-sensitive in JSX, `<Table>` is a component), and over-matches only on a string or comment.
const MAY_HOLD_TABLE =
  /<\s*(?:table|thead|tbody|tfoot|tr|th|td|caption|colgroup)\b|role\s*[=:]\s*\{?\s*["'`](?:table|grid|treegrid)/;

/** What a file writes by hand, one line each, for the message. */
export function handMadeTables(file: string, text: string): string[] {
  if (!MAY_HOLD_TABLE.test(text)) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const onBase = BASE_IMPORT.test(text);
  const at = (node: ts.Node) =>
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      if (TAGS.has(tag) || (!onBase && ROW_TAGS.has(tag))) found.push(`line ${at(node)}: <${tag}>`);
      for (const attribute of node.attributes.properties) {
        if (!ts.isJsxAttribute(attribute) || attribute.name.getText(source) !== "role") continue;
        const value = attribute.initializer;
        if (value && ts.isStringLiteral(value) && ROLES.has(value.text)) {
          found.push(`line ${at(attribute)}: role="${value.text}"`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** What breaks the rule, from the tables found by file and the list of exceptions. */
export function findProblems(found: Map<string, string[]>, exceptions: Exceptions) {
  const problems: string[] = [];
  for (const [file, tables] of found) {
    if (tables.length > 0 && !(file in exceptions)) {
      problems.push(
        `${file}: a table written by hand (${tables.join(", ")}). Build it on components/table/.`,
      );
    }
  }
  for (const file of Object.keys(exceptions)) {
    if (!found.has(file))
      problems.push(
        `${file}: listed, but it is gone or no longer a file this check reads. Remove its entry.`,
      );
    else if (found.get(file)?.length === 0) {
      problems.push(`${file}: listed, but it holds no table by hand any more. Remove its entry.`);
    }
  }
  return problems;
}

export function readExceptions(): Exceptions {
  return JSON.parse(readFileSync(exceptionsFile, "utf8"));
}

export function readTables() {
  const listed = execFileSync("git", ["ls-files", "-z", WHERE], { cwd: root, maxBuffer: 1 << 28 })
    .toString()
    .split("\0")
    .filter(isChecked);
  return new Map(
    listed.map((file) => [file, handMadeTables(file, readFileSync(join(root, file), "utf8"))]),
  );
}

if (process.argv[1] === import.meta.filename) {
  const problems = findProblems(readTables(), readExceptions());
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s). The rule is in docs/dev/interface.md.`);
    process.exit(1);
  }
  console.log("No table written by hand outside components/table/, but the listed ones.");
}
