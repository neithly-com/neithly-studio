import {
  applyChanges,
  type DatabaseEdit,
  type Edit,
  editWorkflow,
  namesAt,
  type ScopeName,
  type ValueEdit,
  type ValueImport,
  type ValueInput,
} from "@repo/element-index";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { hasOwnFields } from "#src/components/organigram/value-types";
import {
  type CompletionAnswer,
  type CompletionItem,
  completionItemsOf,
  type CompletionKind,
  completionKindOf,
  type Position,
} from "#src/lib/editor/completion-items";
import {
  type LanguageServerClient,
  type LanguageServerStatus,
  ROOT,
} from "#src/lib/editor/language-server";

// What the drawer asks TypeScript while an expression is typed (ADR 0019, « La complétion d'une
// expression »). The question is about a copy of the file beside it, so that its imports and its
// scope are the file's own: the text the outline was read in, with the value typed where the
// writer would write it. The file itself never gets what is typed. Of the answer, the drawer
// keeps what it would write. No CodeMirror here: the drawer must not pull the editor in.

/** The value the writer is given to find where a typed value goes. */
export const SENTINEL = "__expression__";
/** The name of a field added without a name, or under one the writer refuses. */
export const ANY_FIELD = "__field__";
/**
 * The trigger characters TypeScript 7 declares and that mean something in an expression; it
 * refuses one it does not declare (-32603). The Code view's `/ @ <` have no use here.
 */
export const TRIGGERS = [".", '"', "'"] as const;

/** An edit of the writer that writes a value: of a part, or a condition of a database step. */
export type ValueWrite =
  | ValueEdit
  | Extract<DatabaseEdit, { kind: "where" }>
  // The code of a block, or of the method of a step: statements, written in place of the sentinel.
  | Extract<Edit, { kind: "code" | "method" }>;
/** A value of a part, as an edit of the writer: where a value typed in a field goes. */
export type Place = (value: ValueInput) => ValueWrite;
/** A question of the field: its value, the caret, and the trigger character typed, if any. */
export interface Question {
  typed: string;
  caret: number;
  trigger?: string;
  /**
   * Only the fields and properties of what is before the dot, no method: the list of references
   * asks so for the fields of each name it offers.
   */
  fields?: true;
}
/** A proposition: what replaces `from`-`to` of the value, and what the typing filters on. */
export interface ExpressionItem {
  label: string;
  insert: string;
  from: number;
  to: number;
  filter: string;
  /** What it is, as TypeScript says: the list shows it as the editor does. */
  kind?: CompletionKind;
  /** The module of a name the file does not import yet, as TypeScript says it (#1563). */
  source?: string;
  /** TypeScript's item, kept for a name to import: asked what to import when it is picked. */
  raw?: CompletionItem;
}
/**
 * An answer: the status of TypeScript, where the word starts, and the propositions. `importOf`
 * says what a proposition of a name to import asks the file to import, once TypeScript is asked.
 */
export interface Answer {
  status: LanguageServerStatus;
  start: number;
  items: ExpressionItem[];
  incomplete: boolean;
  importOf?: (item: ExpressionItem) => Promise<ValueImport | undefined>;
}
export type Complete = (question: Question, signal: AbortSignal) => Promise<Answer>;
/** The completion of a value, at the first of its places the writer takes. */
export type CompleteAt = (...places: Place[]) => Complete;
/**
 * The file around a value as the writer would write it, the names the code has there, and those
 * the file declares as a class.
 */
export interface Slot {
  before: string;
  after: string;
  names: ReadonlySet<string>;
  classes: ReadonlySet<string>;
}

const WORD_END = /[$\p{ID_Continue}\u200c\u200d]*$/u;
/**
 * A name that is not a member: not after `.` or `?.`, spaces allowed. The dots of a spread
 * (`...name`) are no member access.
 */
const FREE_NAME =
  /(?<![$\p{ID_Continue}\u200c\u200d])(?<!(?<!\.)\.\s*)[$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*/gu;
/** A name at the start of a text. */
const NAME_AT = /^[$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*/u;
/** The one parameter of an arrow function written without parentheses: `x =>`. */
const LONE_PARAMETER =
  /(?<![$\p{ID_Continue}\u200c\u200d])(?<!(?<!\.)\.\s*)([$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*)\s*=>/gu;
/** The name of a function: `function name`, `function* name`. */
const FUNCTION_NAME =
  /(?<![$\p{ID_Continue}\u200c\u200d])(?<!(?<!\.)\.\s*)function(?![$\p{ID_Continue}\u200c\u200d])\s*\*?\s*([$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*)/gu;
/** The name of a class: `class Name`. */
const CLASS_NAME =
  /(?<![$\p{ID_Continue}\u200c\u200d])(?<!(?<!\.)\.\s*)class(?![$\p{ID_Continue}\u200c\u200d])\s*([$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*)/gu;
/** A keyword that declares variables. */
const DECLARATION =
  /(?<![$\p{ID_Continue}\u200c\u200d])(?<!(?<!\.)\.\s*)(?:const|let|var)(?![$\p{ID_Continue}\u200c\u200d])/gu;
/** The keywords whose parentheses, before a block, hold no parameter: `if (x) {`. */
const CONTROL = new Set(["if", "for", "while", "switch", "with"]);
/** A reference the writer reads: a name, then names after dots (`label.status`, `a?.b`). */
const REFERENCE =
  /^[$_\p{ID_Start}][$\p{ID_Continue}‌‍]*(?:\??\.[$_\p{ID_Start}][$\p{ID_Continue}‌‍]*)+$/u;
/** Completion item kinds of the protocol. */
const FIELD = 5;
const VARIABLE = 6;
const CLASS = 7;
const PROPERTY = 10;
const KEYWORD = 14;
/** TypeScript's rank of a name of the scope (`11`), as against a global (`15`). */
const IN_SCOPE = "11";

/**
 * The copy of a file, beside it in its folder: `x.workflow.ts` is `x.workflow.__expr__.ts`. Its
 * folder makes it part of the project its file is in.
 */
export function copyUriOf(path: string) {
  return ROOT + path.replace(/(\.[cm]?[jt]sx?)$/, ".__expr__$1");
}

/**
 * Where a value goes in the file, as the writer would write it: undefined when it refuses the
 * place. The names are those the code has there, which leave out the names declared further
 * down. They are read on the text with the sentinel: a half-typed value may hide some.
 *
 * `reading`: the same place with a value that reads the names typed (`[input]`), written in its
 * place. The writer gives a step what run has at its call when its value reads it (`input:
 * Input`, J13): the copy has it too, or TypeScript would not know `input` in the step. One run of
 * the writer still: the sentinel goes where that value went. Refused, the copy is written without
 * them.
 */
export function slotOf(
  path: string,
  text: string,
  edit: ValueWrite,
  reading?: { edit: ValueWrite; value: string },
): Slot | undefined {
  const changes = changesOf(path, text, edit, reading);
  const change = changes?.find((one) => one.insert.includes(SENTINEL));
  if (!changes || !change) return undefined;
  // The changes do not overlap: those before it move it by what they add.
  const shift = changes
    .filter((other) => other.from < change.from)
    .reduce((sum, other) => sum + other.insert.length - (other.to - other.from), 0);
  const at = change.from + shift + change.insert.lastIndexOf(SENTINEL);
  const applied = applyChanges(text, changes);
  return {
    before: applied.slice(0, at),
    after: applied.slice(at + SENTINEL.length),
    names: new Set(namesAt(applied, at).map((name) => name.name)),
    // Read on the text as it is, comments and strings included: a name found there that is not
    // a class only has its kind 7 checked, which drops at most a type alias of that name.
    classes: new Set(Array.from(applied.matchAll(CLASS_NAME), (match) => match[1] ?? "")),
  };
}

/**
 * Where a value starts in the file, at the first of its places the writer takes: its first
 * character, or where it would go when the code has none there. None taken: where its part starts.
 */
export function valueStart(path: string, text: string, places: readonly Place[]) {
  let at = 0;
  for (const [index, place] of places.entries()) {
    const edit = place({ expression: SENTINEL });
    if (index === 0) at = edit.at;
    const result = editWorkflow(path, text, edit);
    if ("refused" in result) continue;
    const change = result.changes.find((one) => one.insert.includes(SENTINEL));
    // Replaced, the value starts where the change does; added with its name, where it goes in.
    if (change) return Math.min(change.from + change.insert.indexOf(SENTINEL), change.to);
  }
  return at;
}

/** The line breaks of the protocol: CRLF, CR and LF. Characters are UTF-16 units, as in JS. */
const BREAK = /\r\n|\r|\n/g;

/** The position of an offset of a text, as the language server counts it. */
export function positionAt(text: string, offset: number): Position {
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
export function offsetAt(text: string, position: Position): number {
  let line = 0;
  let start = 0;
  for (const match of text.matchAll(BREAK)) {
    if (line === position.line) return Math.min(start + position.character, match.index);
    line += 1;
    start = match.index + match[0].length;
  }
  return line === position.line ? Math.min(start + position.character, text.length) : text.length;
}

/** Where the word that ends at the caret starts. */
export function wordStart(typed: string, caret: number) {
  return caret - (WORD_END.exec(typed.slice(0, caret))?.[0].length ?? 0);
}

/**
 * Whether the word is a member, after a dot (`a.`, `a?.`, spaces allowed): not after the dots of
 * a spread (`[...a`), where it is a name of the scope.
 */
export function memberBefore(typed: string, start: number) {
  return /(?<!\.)\.\s*$/.test(typed.slice(0, start));
}

/**
 * Whether the word is read on `this` or `super`, through a chain of members, calls and indexes
 * (`this.`, `this.db.`, `this.db.query(x).`, `super.`): a step, or a member of the class, which
 * the drawer never writes.
 */
export function rootedAtThis(typed: string, caret: number) {
  const names: string[] = [];
  let at = wordStart(typed, caret);
  const skipSpaces = () => {
    while (at > 0 && /\s/.test(typed[at - 1] ?? "")) at -= 1;
  };
  for (;;) {
    skipSpaces();
    if (typed[at - 1] !== ".") break;
    at -= typed[at - 2] === "?" ? 2 : 1;
    skipSpaces();
    const close = typed[at - 1];
    if (close === ")" || close === "]") {
      const open = openingOf(typed, at - 1);
      if (open < 0) break;
      at = open;
      skipSpaces();
    }
    const name = WORD_END.exec(typed.slice(0, at))?.[0] ?? "";
    if (name === "") break;
    names.push(name);
    at -= name.length;
  }
  return names.some((name) => name === "this" || name === "super");
}

/** Where the group closed at `close` opens, or -1 when it does not. */
function openingOf(text: string, close: number) {
  const closing = text[close];
  const opening = closing === ")" ? "(" : "[";
  let depth = 0;
  for (let index = close; index >= 0; index -= 1) {
    if (text[index] === closing) depth += 1;
    else if (text[index] === opening && --depth === 0) return index;
  }
  return -1;
}

/**
 * Where the group opened at `open` (a parenthesis, a bracket or a brace) closes, or the end of
 * the code when it does not.
 */
function closingOf(code: string, open: number) {
  let depth = 0;
  for (let index = open; index < code.length; index += 1) {
    const char = code[index];
    if (char === "(" || char === "[" || char === "{") depth += 1;
    else if ((char === ")" || char === "]" || char === "}") && --depth === 0) return index;
  }
  return code.length;
}

/**
 * A typed text as code: the contents of its strings, of its template literals (not of their
 * `${}`), of its regular expressions and of its comments made spaces, so that no name nor
 * bracket in them counts and offsets hold; and the quote of a string it leaves open at its end.
 * Not a parser: enough to read what an expression binds and whether a string is being typed. A
 * `/` after a value (a name, a number, a closing bracket, a string) divides, as in JavaScript.
 */
function codeIn(text: string): { code: string; quote?: '"' | "'" } {
  const code = text.split("");
  const blank = (from: number, to: number) => {
    for (let index = from; index < Math.min(to, text.length); index += 1) code[index] = " ";
  };
  // The depth of braces at which each `${` still open was met, the innermost last.
  const substitutions: number[] = [];
  let braces = 0;
  // Whether what comes before ends a value: a `/` then divides, else it starts an expression.
  let value = false;
  let quote: '"' | "'" | undefined;
  let at = 0;
  /** Reads the text of a template literal, from `at` to its end or to a `${`. */
  const template = () => {
    const from = at;
    while (at < text.length) {
      const char = text[at];
      if (char === "\\") at += 2;
      else if (char === "`") {
        blank(from, at);
        at += 1;
        value = true;
        return;
      } else if (char === "$" && text[at + 1] === "{") {
        blank(from, at);
        substitutions.push(braces);
        braces += 1;
        at += 2;
        value = false;
        return;
      } else at += 1;
    }
    blank(from, at);
  };
  while (at < text.length) {
    const char = text[at] ?? "";
    const next = text[at + 1];
    if (char === '"' || char === "'") {
      const from = at + 1;
      at = from;
      while (at < text.length && text[at] !== char && text[at] !== "\n" && text[at] !== "\r") {
        at += text[at] === "\\" ? 2 : 1;
      }
      blank(from, at);
      // Open at the very end, not before an escape typed last: the string being typed.
      if (at === text.length) quote = char;
      if (text[at] === char) at += 1;
      value = true;
    } else if (char === "`") {
      at += 1;
      template();
    } else if (char === "/" && next === "/") {
      const end = text.slice(at).search(/[\r\n]/);
      const to = end < 0 ? text.length : at + end;
      blank(at, to);
      at = to;
    } else if (char === "/" && next === "*") {
      const end = text.indexOf("*/", at + 2);
      const to = end < 0 ? text.length : end + 2;
      blank(at, to);
      at = to;
    } else if (char === "/" && !value) {
      const from = at + 1;
      let inClass = false;
      at = from;
      while (at < text.length && text[at] !== "\n" && text[at] !== "\r") {
        const inner = text[at];
        if (inner === "/" && !inClass) break;
        if (inner === "[") inClass = true;
        else if (inner === "]") inClass = false;
        at += inner === "\\" ? 2 : 1;
      }
      blank(from, at);
      if (text[at] === "/") at += 1;
      value = true;
    } else if (char === "}" && substitutions.at(-1) === braces - 1) {
      substitutions.pop();
      braces -= 1;
      at += 1;
      template();
    } else {
      if (char === "{") braces += 1;
      else if (char === "}") braces -= 1;
      if (!/\s/.test(char)) value = /[$)\]}\p{ID_Continue}\u200c\u200d]/u.test(char);
      at += 1;
    }
  }
  return { code: code.join(""), quote };
}

/**
 * What the copy adds at the caret to close a string the value leaves open there: TypeScript 7
 * offers nothing in an unterminated string compared to a union (`status === "`). Nothing when a
 * quote further on the line closes it (`"pe‸nding"`): TypeScript then gives the literals over the
 * whole of the one written, and a quote added at the caret would leave it nothing. The string
 * open right after a `[` gets the bracket too (`item[""]`): followed by a comma in the copy (a
 * field before another, an address), `item["", quantity: …` reads as a comma expression in the
 * open `[`, where TypeScript offers no member.
 *
 * The next quote of the same kind closes the string only where a closing quote can stand: not
 * right before a name, nor before a quote or a backslash, spaces between or not; and, for a
 * string opened right after `[`, only before `]` or `,`, spaces between or not (a key, an item).
 * Elsewhere it opens a string written further on, which a value often has, the field holding it
 * on one line (`"‸ || status === "review"`, `item["‸ ?? "none"`, `item["‸ + " " + item.id`):
 * sent as typed, TypeScript would take the code up to that quote for the caret's string, and give
 * a range over it that a pick would delete. A closing quote is followed by a name only in code no
 * formatter wrote (`"k"in o`). Still a heuristic: outside `[`, a later string that opens with a
 * punctuation mark, or with spaces then anything but a quote or a backslash (`"/refunds"`,
 * `" x"`), is taken for the close, as is one after `[` that opens with `]` or `,` (`", "`); the
 * copy goes as typed, where TypeScript 7.0.2 offers nothing. No check of TypeScript's ranges can
 * back this up: in a copy sent as typed, TypeScript ends the string at the very quote found here,
 * so a range over the code before that quote ends where one over the rest of a literal being
 * edited does (`"in‸ progress"`). The stop at a line break follows JavaScript: in a value on
 * several lines, a string ends with its line.
 */
function closingAt(typed: string, caret: number) {
  const { code, quote } = codeIn(typed.slice(0, caret));
  if (quote === undefined) return "";
  let at = caret;
  while (at < typed.length && typed[at] !== quote && typed[at] !== "\n" && typed[at] !== "\r") {
    at += typed[at] === "\\" ? 2 : 1;
  }
  // Its contents are blanks in the code: the last quote there opens it.
  const opened = code.lastIndexOf(quote);
  const keyed = /\[\s*$/.test(code.slice(0, opened));
  const next = typed.slice(at + 1);
  if (
    typed[at] === quote &&
    !/^(?:[$\p{ID_Continue}\u200c\u200d]|\s*["'`\\])/u.test(next) &&
    (!keyed || /^\s*[\],]/.test(next))
  ) {
    return "";
  }
  return keyed && !/^\s*\]/.test(typed.slice(caret)) ? `${quote}]` : quote;
}

/**
 * Where a type annotation that starts at `from` ends: at the `=>` of an arrow function, or at the
 * `{` of a body after a whole type (a `{` after `:`, `|` or `&` opens an object type); -1 when
 * something else ends it first (`ok ? (x) : y`). `<…>` count as brackets, a `=>` in them does not.
 */
function typeEnd(code: string, from: number) {
  let depth = 0;
  let last = ":";
  for (let at = from; at < code.length; at += 1) {
    const char = code[at] ?? "";
    if (/\s/.test(char)) continue;
    if (char === "=" && code[at + 1] === ">") {
      if (depth === 0) return at;
      at += 1;
    } else if (depth === 0 && char === "{" && /[$)\]}>\p{ID_Continue}\u200c\u200d]/u.test(last)) {
      return at;
    } else if ("([{<".includes(char)) depth += 1;
    else if (")]}>".includes(char)) {
      if (depth === 0) return -1;
      depth -= 1;
    } else if (depth === 0 && ",;=".includes(char)) return -1;
    last = char;
  }
  return -1;
}

/**
 * Whether the parentheses at `open`-`close` of a code hold parameters: followed by `=>`, by a
 * return type and then `=>` or a body, or by a body after a function or a method (`function (`,
 * `function* (`, `name(`, `get name(`, `name<T>(`, `[key](`, and `catch (`), not after `if`,
 * `for`, `while`, `switch` or `with`.
 */
function holdsParameters(code: string, open: number, close: number) {
  let next = close + 1;
  while (/\s/.test(code[next] ?? "")) next += 1;
  if (code.startsWith("=>", next)) return true;
  if (code[next] === ":") return typeEnd(code, next + 1) >= 0;
  if (code[next] !== "{") return false;
  const head = code.slice(0, open).trimEnd();
  const name = WORD_END.exec(head)?.[0] ?? "";
  return name === "" ? /[>*\]]$/.test(head) : !CONTROL.has(name);
}

/**
 * The names a `const`, `let` or `var` declares, its keyword ending at `from`: the name or the
 * pattern of each declarator, a `for (const x of …)` included.
 */
function declaratorsAt(code: string, from: number) {
  const names: string[] = [];
  let at = from;
  for (;;) {
    while (/\s/.test(code[at] ?? "")) at += 1;
    if (code[at] === "{" || code[at] === "[") {
      const close = closingOf(code, at);
      names.push(...(code.slice(at + 1, close).match(FREE_NAME) ?? []));
      at = close + 1;
    } else {
      const name = NAME_AT.exec(code.slice(at))?.[0];
      if (name === undefined) return names;
      names.push(name);
      at += name.length;
    }
    // Past its type and its value, to the comma before the next one.
    let depth = 0;
    for (; at < code.length; at += 1) {
      const char = code[at];
      if (char === "(" || char === "[" || char === "{") depth += 1;
      else if (char === ")" || char === "]" || char === "}") {
        if (depth === 0) return names;
        depth -= 1;
      } else if (depth === 0 && char === ";") return names;
      else if (depth === 0 && char === ",") break;
    }
    if (at >= code.length) return names;
    at += 1;
  }
}

/**
 * The names a code binds: the parameters of an arrow function, of a function and of a method,
 * the name of a function or a class, a `catch` binding, and what `const`, `let` or `var`
 * declares, destructuring included. Never a member, nor what a string or a comment holds (blanks
 * in a code), nor a name only read. Not a parser: it takes a parameter list or a pattern whole,
 * keys, default values and types included, and the scope of each function is not read, so that
 * a parameter of a sibling function counts as well (`f((label) => label) && la`); so does a name
 * read in parentheses before the `:` of a conditional whose other branch is an arrow function
 * (`ok ? (label) : (x) => la`), read as a return type. That only lets through a name TypeScript
 * offers, which may fail at run time only where such a name shadows one declared further down.
 */
function declaredIn(code: string): Set<string> {
  const declared = new Set<string>();
  const add = (names: Iterable<string>) => {
    for (const name of names) declared.add(name);
  };
  for (const pattern of [LONE_PARAMETER, FUNCTION_NAME, CLASS_NAME]) {
    add(Array.from(code.matchAll(pattern), (match) => match[1] ?? ""));
  }
  for (let open = code.indexOf("("); open >= 0; open = code.indexOf("(", open + 1)) {
    const close = closingOf(code, open);
    if (close < code.length && holdsParameters(code, open, close)) {
      add(code.slice(open + 1, close).match(FREE_NAME) ?? []);
    }
  }
  for (const match of code.matchAll(DECLARATION)) {
    add(declaratorsAt(code, match.index + match[0].length));
  }
  return declared;
}

const isAutoImport = (data: unknown) =>
  typeof data === "object" && data !== null && "autoImport" in data && Boolean(data.autoImport);

/**
 * The module of a name to import, when TypeScript 7 says it with the item (`data.autoImport`): the
 * name is imported as itself, so an item that renames its export, or a default export, is not one.
 */
function moduleOf(item: CompletionItem): string | undefined {
  const { data } = item;
  if (typeof data !== "object" || data === null || !("autoImport" in data)) return undefined;
  const given = data.autoImport as { moduleSpecifier?: unknown; exportName?: unknown } | null;
  if (typeof given !== "object" || given === null) return undefined;
  if (typeof given.moduleSpecifier !== "string") return undefined;
  if (typeof given.exportName === "string" && given.exportName !== item.label) return undefined;
  return given.moduleSpecifier;
}

/** The kinds of name an expression reads as a value: a function, a variable, a class, a constant. */
const IMPORTED_KINDS = new Set([3, VARIABLE, CLASS, 13, 21]);

const IMPORT_LINE = /^\s*import\s*\{\s*([$\w]+)\s*\}\s*from\s*["']([^"']+)["']\s*;?\s*$/;
const FROM = /^[^;]*?\bfrom\s*["']([^"']+)["']/s;

/**
 * What the edits TypeScript gives with an item import: a whole line (`import { name } from "m"`),
 * or a name added to the braces of an import the file has (its module read in `copy`, after the
 * edit). The name is the item's: an alias is not written.
 */
function importedBy(
  item: CompletionItem,
  edits: readonly { range: { end: Position }; newText: string }[],
  copy: string,
): ValueImport | undefined {
  for (const edit of edits) {
    const line = IMPORT_LINE.exec(edit.newText.trim());
    if (line?.[1] === item.label && line[2]) return { name: item.label, module: line[2] };
    if (copy === "" || !edit.newText.split(/[\s,]+/).includes(item.label)) continue;
    const after = FROM.exec(copy.slice(offsetAt(copy, edit.range.end)));
    if (after?.[1]) return { name: item.label, module: after[1] };
  }
  return undefined;
}

/**
 * Whether the pick can write the import: TypeScript gave an edit the writer can write (a named
 * import), or gives it only once asked (the item has its `data`).
 */
/** Whether TypeScript names the module of the import with its item. */
const hasModule = (data: unknown) =>
  typeof data === "object" &&
  data !== null &&
  "autoImport" in data &&
  typeof data.autoImport === "object" &&
  data.autoImport !== null &&
  "moduleSpecifier" in data.autoImport;

const importable = (item: CompletionItem) =>
  !item.additionalTextEdits?.length
    ? item.data !== undefined && (!hasModule(item.data) || moduleOf(item) !== undefined)
    : /\{\s*[$\w]+\s*\}\s*from/.test(
        item.additionalTextEdits.map((edit) => edit.newText).join(""),
      ) ||
      item.additionalTextEdits.some((edit) => edit.newText.split(/[\s,]+/).includes(item.label));

/**
 * TypeScript's order of ranks, and the label within a rank: TypeScript 7 gives the items of one
 * rank in an order that changes from one answer to the next, and ↓ Entrée must take the same.
 */
const byRank = (items: CompletionItem[]) =>
  items.toSorted(
    (a, b) =>
      (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label) ||
      a.label.localeCompare(b.label),
  );

/**
 * What of TypeScript's answer the drawer offers, by TypeScript's rank then by label: not what
 * it would not write. That is a snippet, an import to add, a step or a member of the class
 * (`this.`, `super.`), the `this` keyword, a name of the scope the code does not have there
 * (declared further down, `arguments`), or an edit outside the value. A name the expression
 * binds itself before the word (a parameter, a `const`) is offered. `closing` is what the copy
 * has after the caret that the value has not (a quote that closes a string, and its bracket):
 * an edit over it ends at the caret. With `fields`, only fields and properties are kept.
 */
export function itemsOf(
  items: CompletionItem[],
  {
    copy,
    slot,
    typed,
    caret,
    closing = "",
    fields = false,
  }: {
    copy: string;
    slot: Slot;
    typed: string;
    caret: number;
    closing?: string;
    fields?: boolean;
  },
): { start: number; items: ExpressionItem[] } {
  const start = wordStart(typed, caret);
  const member = memberBefore(typed, start);
  // Bound before the word: a name being typed, or bound only further on, is not declared there.
  const declared = declaredIn(codeIn(typed.slice(0, start)).code);
  /** The offset in the value of a position of the copy. */
  const offsetIn = (position: Position) => {
    const offset = offsetAt(copy, position) - slot.before.length;
    return offset <= caret ? offset : Math.max(caret, offset - closing.length);
  };
  const kept: ExpressionItem[] = [];
  for (const item of byRank(items)) {
    if (fields && item.kind !== FIELD && item.kind !== PROPERTY) continue;
    if (item.insertTextFormat === 2) continue;
    const importing = isAutoImport(item.data) || (item.additionalTextEdits?.length ?? 0) > 0;
    // A name to import is offered when it is a value the expression reads, from a module the
    // import of which the writer can write: the pick writes the import with the value (#1563).
    if (importing && (!IMPORTED_KINDS.has(item.kind ?? 0) || !importable(item))) continue;
    const insert = item.textEdit?.newText ?? item.insertText ?? item.label;
    if (insert.startsWith("this.") || insert.startsWith("super.")) continue;
    if (item.kind === KEYWORD && (item.label === "this" || item.label === "super")) continue;
    // Reading a name of the scope where the code does not have it fails at run time: in
    // Expression mode, the writer checks the syntax only. TypeScript 7 gives an import, a
    // variable or a parameter as a variable (6), and the names of the code list them wherever
    // the value can read them (but for a `declare` at the top of the file). It gives a class as
    // a class (7), listed as well, but a type alias too, which they leave out: only a name the
    // file declares as a class is checked. Not an enum (13): they leave out an enum declared in
    // a block, before the value as after it, and checking it would drop one the value can read;
    // `scope.ts` listing those would let it be checked.
    const checked = item.kind === VARIABLE || (item.kind === CLASS && slot.classes.has(item.label));
    if (
      !member &&
      item.sortText === IN_SCOPE &&
      checked &&
      !slot.names.has(item.label) &&
      !declared.has(item.label)
    ) {
      continue;
    }
    let from = start;
    let to = caret;
    if (item.textEdit) {
      const range = "range" in item.textEdit ? item.textEdit.range : item.textEdit.insert;
      from = offsetIn(range.start);
      to = offsetIn(range.end);
      if (from < 0 || to > typed.length || from > to) continue;
      // TypeScript stretches its range over the word only when the name starts with it, case
      // included (`delivered.Or` gets the dot alone); the field filters ignoring the case, and a
      // pick must leave nothing of the word.
      if (to >= start && to < caret) to = caret;
    }
    const kind = completionKindOf(item.kind);
    const source = importing
      ? (moduleOf(item) ?? item.labelDetails?.description ?? item.detail)
      : undefined;
    kept.push({
      label: item.label,
      insert,
      from,
      to,
      filter: item.filterText ?? item.label,
      ...(kind ? { kind } : {}),
      ...(importing ? { raw: item, ...(source ? { source } : {}) } : {}),
    });
  }
  return { start, items: kept };
}

/**
 * The copy of a file in the language server, for the questions of a drawer. Opened at the first
 * question, sent again whole only when its text changed, closed on release. TypeScript 7 stops
 * on a change of a file it has not opened or has closed, and on a resolve without its data: none
 * is ever sent. A client never reconnects: a new one gets a new copy.
 */
export class ExpressionDocument {
  private opened = false;
  private sent = "";
  /** Counts on across releases: a version is never used twice. */
  private version = 0;

  constructor(
    readonly client: LanguageServerClient,
    readonly uri: string,
    readonly languageId: string,
  ) {}

  get status() {
    return this.client.status;
  }

  /** The copy holds this text on TypeScript's side: opened, or changed when it differs. */
  private sync(text: string) {
    const { uri } = this;
    if (!this.opened) {
      this.version += 1;
      this.client.notify("textDocument/didOpen", {
        textDocument: { uri, languageId: this.languageId, version: this.version, text },
      });
      this.opened = true;
      this.sent = text;
    } else if (text !== this.sent) {
      this.version += 1;
      this.client.notify("textDocument/didChange", {
        textDocument: { uri, version: this.version },
        contentChanges: [{ text }],
      });
      this.sent = text;
    }
  }

  /**
   * What TypeScript refuses in the copy (`textDocument/diagnostic`): the errors only, each with
   * where it starts. None when it cannot be asked.
   */
  async errors(text: string, signal: AbortSignal): Promise<{ at: number; message: string }[]> {
    if (this.client.status !== "ready" || signal.aborted) return [];
    this.sync(text);
    try {
      const report = await this.client.request<{
        items?: { range: { start: Position }; severity?: number; message: string }[];
      } | null>("textDocument/diagnostic", { textDocument: { uri: this.uri } }, signal);
      return (report?.items ?? []).flatMap(({ range, severity = 1, message }) =>
        severity === 1 ? [{ at: offsetAt(text, range.start), message }] : [],
      );
    } catch {
      return [];
    }
  }

  /** TypeScript's propositions at a position of the copy: none when it cannot be asked. */
  async complete(
    text: string,
    position: Position,
    trigger: string | undefined,
    signal: AbortSignal,
  ): Promise<{ items: CompletionItem[]; incomplete: boolean } | undefined> {
    if (this.client.status !== "ready" || signal.aborted) return undefined;
    this.sync(text);
    const { uri } = this;
    try {
      const answer = await this.client.request<CompletionAnswer>(
        "textDocument/completion",
        {
          textDocument: { uri },
          position,
          context: trigger ? { triggerKind: 2, triggerCharacter: trigger } : { triggerKind: 1 },
        },
        signal,
      );
      return {
        items: completionItemsOf(answer),
        incomplete: !Array.isArray(answer) && answer?.isIncomplete === true,
      };
    } catch {
      // Given up, failed, or closed: nothing to offer.
      return undefined;
    }
  }

  /** TypeScript's answer about an item (`completionItem/resolve`): what a pick writes besides. */
  async resolve(item: CompletionItem): Promise<CompletionItem | undefined> {
    // TypeScript 7 stops on a resolve without the data of its item.
    if (this.client.status !== "ready" || item.data === undefined) return undefined;
    try {
      return await this.client.request<CompletionItem>("completionItem/resolve", item);
    } catch {
      return undefined;
    }
  }

  /**
   * Closes the copy, when it is open. A question in flight is left to end: TypeScript answers it
   * after the close without harm.
   */
  release() {
    const { uri } = this;
    if (this.opened) this.client.notify("textDocument/didClose", { textDocument: { uri } });
    this.opened = false;
    this.sent = "";
  }
}

/** The changes of a value written in a place, the sentinel in it. */
function changesOf(
  path: string,
  text: string,
  edit: ValueWrite,
  reading?: { edit: ValueWrite; value: string },
) {
  if (reading) {
    const result = editWorkflow(path, text, reading.edit);
    const change =
      "refused" in result
        ? undefined
        : result.changes.find((one) => one.insert.includes(reading.value));
    if (change && !("refused" in result)) {
      const at = change.insert.lastIndexOf(reading.value);
      const insert =
        change.insert.slice(0, at) + SENTINEL + change.insert.slice(at + reading.value.length);
      return result.changes.map((one) => (one === change ? { ...one, insert } : one));
    }
  }
  const result = editWorkflow(path, text, edit);
  return "refused" in result ? undefined : result.changes;
}

/** Words of the language, which no value reads as a name. */
const WORDS = new Set([
  "await",
  "false",
  "in",
  "instanceof",
  "new",
  "null",
  "this",
  "true",
  "typeof",
  "undefined",
  "void",
]);

/**
 * The names a value half typed reads (`input` in `input.or`): those not after a dot, sorted, a
 * word of the language left out. A word of a text is taken too: the writer passes only what run
 * has, so it changes nothing.
 */
export function namesTyped(typed: string): string[] {
  const found = typed.matchAll(/(?<![$\p{ID_Continue}.])[$_\p{ID_Start}][$\p{ID_Continue}]*/gu);
  return [
    ...new Set(Array.from(found, (match) => match[0]).filter((name) => !WORDS.has(name))),
  ].toSorted();
}

/**
 * The completion of the values of a file, for the text the outline was read in: a new one for
 * each reading. The writer runs only for a question asked while TypeScript is ready: never
 * otherwise, and once per place.
 */
export function completerIn(document: ExpressionDocument, path: string, text: string): CompleteAt {
  const slots = new Map<string, Slot | null>();
  const slotAt = (place: Place, typed: string) => {
    const edit = place({ expression: SENTINEL });
    const names = namesTyped(typed);
    const key = JSON.stringify([edit, names]);
    if (!slots.has(key)) {
      const value = `[${names.join(", ")}]`;
      const reading = names.length > 0 ? { edit: place({ expression: value }), value } : undefined;
      slots.set(key, slotOf(path, text, edit, reading) ?? null);
    }
    return slots.get(key) ?? undefined;
  };
  return (...places) =>
    async ({ typed, caret, trigger, fields }, signal) => {
      const { status } = document;
      if (status !== "ready") return { status, start: caret, items: [], incomplete: false };
      const none: Answer = {
        status: "ready",
        start: wordStart(typed, caret),
        items: [],
        incomplete: false,
      };
      if (rootedAtThis(typed, caret)) return none;
      let slot: Slot | undefined;
      for (const place of places) {
        slot = slotAt(place, typed);
        if (slot) break;
      }
      if (!slot) return none;
      // Added after the caret, where no position asked moves.
      const closing = closingAt(typed, caret);
      const copy = slot.before + typed.slice(0, caret) + closing + typed.slice(caret) + slot.after;
      const position = positionAt(copy, slot.before.length + caret);
      const answer = await document.complete(copy, position, trigger, signal);
      // Failed, or closed during the question: the status says which.
      if (!answer) return { ...none, status: document.status };
      return {
        status: "ready",
        ...itemsOf(answer.items, { copy, slot, typed, caret, closing, fields }),
        incomplete: answer.incomplete,
        // What a name to import asks of the file, said when it is picked (#1563).
        importOf: async ({ raw }) => {
          if (!raw) return undefined;
          // Said with the item: nothing to ask TypeScript.
          const named = moduleOf(raw);
          if (named !== undefined) return { name: raw.label, module: named };
          const given = raw.additionalTextEdits?.length ? raw : await document.resolve(raw);
          return given?.additionalTextEdits?.length
            ? importedBy(raw, given.additionalTextEdits, copy)
            : undefined;
        },
      };
    };
}

/**
 * The references an answer about a name and its dot (`label.`) gives: `label.status`, and
 * `delivered?.order_id` where TypeScript replaces the dot of a name that may be null. Not a field
 * that a reference cannot name (`label["content-type"]`): it stays to be typed as an expression.
 */
export function referencesIn(answer: Answer, typed: string): string[] {
  return answer.items.flatMap((item) => {
    const reference = typed.slice(0, item.from) + item.insert + typed.slice(item.to);
    return REFERENCE.test(reference) ? [reference] : [];
  });
}

const NO_FIELDS: ReadonlyMap<string, readonly string[]> = new Map();

/**
 * The fields of the names a list of references offers, by name, as TypeScript gives them after a
 * dot: the result of a step or of a wait has no type the index can read (`httpRequest(…)`), and
 * TypeScript knows it. `ask` asks, at the focus of the field, one name after the other so that
 * the copy holds one question at a time, and never asks again a name it knows for these names;
 * `stop` gives up the question in flight, and what is left is asked at the next focus. Not the
 * file's own names (an import, a table, an event): their members are no data of the run. Other
 * names (the code read again) forget what was known.
 */
export function useFieldsOf(names: readonly ScopeName[]) {
  const [known, setKnown] = useState({ names, fields: NO_FIELDS });
  const running = useRef<AbortController | undefined>(undefined);
  const stop = useCallback(() => {
    running.current?.abort();
    running.current = undefined;
  }, []);
  useEffect(() => stop, [names, stop]);
  const fields = known.names === names ? known.fields : NO_FIELDS;
  const ask = async (complete: Complete | undefined) => {
    if (!complete || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    const asked = new Set(fields.keys());
    try {
      for (const { name, origin, passed, type } of names) {
        // A name passed to a step is not in scope where the value goes: TypeScript knows nothing
        // of it there. A text, a number or a list has no field to list (`id.length`).
        if (origin === "module" || passed || asked.has(name) || !hasOwnFields(type)) continue;
        asked.add(name);
        const typed = `${name}.`;
        const answer = await complete(
          { typed, caret: typed.length, trigger: ".", fields: true },
          controller.signal,
        );
        // Given up, or TypeScript not ready: the rest is asked at the next focus.
        if (controller.signal.aborted || answer.status !== "ready") return;
        const found = referencesIn(answer, typed);
        setKnown((now) => ({
          names,
          fields: new Map(now.names === names ? now.fields : NO_FIELDS).set(name, found),
        }));
      }
    } finally {
      if (running.current === controller) running.current = undefined;
    }
  };
  return { fields, ask, stop };
}

/**
 * The copy of a file for the drawer of a pane: none without a client or a language TypeScript
 * reads. It closes when `drawer` changes (the drawer closed, another part, the Code view), with
 * the client, and with the file. Nothing is opened before a question, so StrictMode's double
 * effect sends nothing.
 */
export function useExpressionDocument(
  client: LanguageServerClient | null | undefined,
  path: string,
  languageId: string | undefined,
  drawer: unknown,
) {
  const document = useMemo(
    () =>
      client && languageId
        ? new ExpressionDocument(client, copyUriOf(path), languageId)
        : undefined,
    [client, path, languageId],
  );
  useEffect(() => () => document?.release(), [document, drawer]);
  return document;
}

/** What TypeScript refuses in the code typed at a place: its first error, or none. */
export type DiagnoseAt = (
  place: Place,
) => (typed: string, signal: AbortSignal) => Promise<string | undefined>;

/**
 * The errors of the code of a block or a step, as it is typed: what the writer would refuse of it
 * (it cannot be read, it leaves its block), then what TypeScript refuses in the file's copy, with
 * the code where the writer would write it. An error outside what is typed (the rest of the file)
 * is not the viewer's to fix here, and is left out. Without TypeScript, the writer's alone.
 */
export function diagnoserIn(
  document: ExpressionDocument | undefined,
  path: string,
  text: string,
): DiagnoseAt {
  return (place) => async (typed, signal) => {
    const written = editWorkflow(path, text, place({ expression: typed }));
    if ("refused" in written) return written.refused;
    if (!document) return undefined;
    const slot = slotOf(path, text, place({ expression: SENTINEL }));
    if (!slot) return undefined;
    const copy = slot.before + typed + slot.after;
    const from = slot.before.length;
    const found = await document.errors(copy, signal);
    return found.find(({ at }) => at >= from && at <= from + typed.length)?.message;
  };
}
