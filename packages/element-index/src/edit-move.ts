import type { SyntaxNode } from "@lezer/common";

import type { MoveEdit } from "./edit";
import { inTemplate } from "./edit-code";
import { dropUnusedImports, ensureImport } from "./edit-imports";
import { type Destination, destinationOf, ENDS, IN_TRANSACTION } from "./edit-insert";
import { checkVariable, prefixAt, prefixOf, transactionAt } from "./edit-names";
import {
  checkKey,
  codeStatement,
  indentOf,
  linesOf,
  quoted,
  refuse,
  removeLines,
  same,
  statementOf,
  type Writer,
} from "./edit-writer";
import type { WorkflowIn } from "./read-file";
import { say } from "./say";
import {
  argumentsOf,
  boundBy,
  children,
  findAll,
  readsName,
  switchCases,
  VALUE_DECLARATIONS,
} from "./syntax";
import type { OutlineNode } from "./types";
import { ENGINE_MODULE, functionParts, walkOutline } from "./workflow";

// Moving parts that exist (#1106): somewhere else in `run`, into a new block, or out of a block
// that goes. Their statements move as they are written, with their comments, at the indentation of
// where they go. What they declare must still be known where it is read, and what they read must be
// known where they go: the code would not compile, and the person would find out at the check.

/** Statements that follow each other in one block, and the lines they take. */
interface Range {
  workflow: WorkflowIn;
  block: SyntaxNode;
  statements: SyntaxNode[];
  from: number;
  to: number;
}

const inside = (offset: number, range: { from: number; to: number }) =>
  range.from <= offset && offset < range.to;

/** The statements of a part: one, or those of a block of code. */
function statementsOf(writer: Writer, at: number, node: OutlineNode) {
  if (node.kind !== "code") return [statementOf(writer, at, node)];
  const first = codeStatement(writer, node.at.from);
  return children(first.parent ?? first).filter(
    (statement) => statement.from >= first.from && statement.to <= node.at.to,
  );
}

function rangeOf(writer: Writer, at: number, last = at): Range {
  const { node, workflow } = writer.part(at);
  const end = writer.part(last);
  const first = statementsOf(writer, at, node)[0];
  const final = statementsOf(writer, last, end.node).at(-1);
  const block = first?.parent;
  if (!first || !final?.parent || !block || !same(block, final.parent) || final.to < first.to) {
    return refuse(say("move.apart"));
  }
  const above = linesOf(writer, first);
  const below = linesOf(writer, final);
  if (!above || !below) return refuse(say("edit.notHere"));
  const statements = children(block).filter(
    (statement) => statement.from >= first.from && statement.to <= final.to,
  );
  return { workflow, block, statements, from: above.from, to: below.to };
}

/** The lines of a text, moved from an indentation to another; those of a template are text. */
function reindented(writer: Writer, from: number, to: number, was: string, now: string) {
  let start = from;
  return writer.text
    .slice(from, to)
    .split("\n")
    .map((line) => {
      const at = start;
      start += line.length + 1;
      if (inTemplate(writer.source, at)) return line;
      if (line.trim() === "") return "";
      return now + (line.startsWith(was) ? line.slice(was.length) : line.trimStart());
    })
    .join("\n");
}

// --- Names ---------------------------------------------------------------------------------

/**
 * Where the variable `name` is declared for code at `scope`, up to `run`; none for one of the file,
 * or that nothing declares. The blocks and functions `visibleNames` goes through.
 */
function bindingOf(writer: Writer, name: string, scope: SyntaxNode, run: SyntaxNode) {
  const among = (nodes: SyntaxNode[]) => nodes.find((node) => writer.source.of(node) === name);
  const declaredBy = (statements: SyntaxNode[]) =>
    among(
      statements.filter((statement) => VALUE_DECLARATIONS.has(statement.name)).flatMap(boundBy),
    );
  let inner: SyntaxNode | undefined;
  for (let node: SyntaxNode | null = scope; node; inner = node, node = node.parent) {
    let found: SyntaxNode | undefined;
    if (node.name === "Block") {
      found = declaredBy(children(node));
    } else if (node.name === "SwitchStatement" && inner?.name !== "ParenthesizedExpression") {
      // Its cases are one block, but for those in braces; what it looks at is out of it.
      found = declaredBy(switchCases(node).flatMap(({ statements }) => statements));
    } else if (node.name === "ForStatement") {
      const spec =
        node.getChild("ForOfSpec") ?? node.getChild("ForInSpec") ?? node.getChild("ForSpec");
      found = among(boundBy(spec?.getChild("VariableDeclaration") ?? spec));
    } else if (node.name === "CatchClause") found = among(boundBy(node));
    found ??= among(boundBy(node.getChild("ParamList")));
    if (found) return found;
    if (same(node, run)) return undefined;
  }
  return undefined;
}

/** The name of the innermost part that holds `offset`, when it has one. */
function partNameAt(workflow: WorkflowIn, offset: number) {
  let inner: OutlineNode | undefined;
  walkOutline(workflow.indexed.outline, (node) => {
    if (!inside(offset, node.at)) return;
    if (!inner || node.at.from >= inner.at.from) inner = node;
  });
  return inner && "key" in inner ? inner.key : undefined;
}

/** The names statements declare for the ones after them. */
const declaredIn = (writer: Writer, statements: SyntaxNode[]) =>
  new Set(
    statements
      .filter((statement) => VALUE_DECLARATIONS.has(statement.name))
      .flatMap((statement) => boundBy(statement).map((node) => writer.source.of(node))),
  );

/** What the statements declare is read only where `known` says it still is, or by themselves. */
function checkReaders(writer: Writer, range: Range, known: (reader: SyntaxNode) => boolean) {
  const { source } = writer;
  const run = writer.runOf(range.workflow);
  const declared = declaredIn(writer, range.statements);
  if (declared.size === 0) return;
  for (const reader of findAll(range.block, readsName)) {
    const name = source.of(reader);
    if (!declared.has(name) || inside(reader.from, range) || known(reader)) continue;
    const binding = bindingOf(writer, name, reader, run);
    if (!binding || !inside(binding.from, range)) continue;
    const statement = range.statements.find((one) => inside(binding.from, one));
    const part = partIn(range.workflow, statement) ?? name;
    const by = partNameAt(range.workflow, reader.from);
    refuse(by ? say("move.usedBy", { reader: by, part }) : say("move.usedAfter", { part }));
  }
}

/** The name of the part a statement is (`const paid = await this.pay()`), when it has one. */
function partIn(workflow: WorkflowIn, statement: SyntaxNode | undefined) {
  let name: string | undefined;
  walkOutline(workflow.indexed.outline, (node) => {
    if (statement && name === undefined && "key" in node && inside(node.at.from, statement)) {
      name = node.key;
    }
  });
  return name;
}

/** What the statements read is the same variable where they go, declared before. */
function checkReads(writer: Writer, range: Range, to: Destination) {
  const run = writer.runOf(range.workflow);
  for (const reader of range.statements.flatMap((statement) => findAll(statement, readsName))) {
    const name = writer.source.of(reader);
    const was = bindingOf(writer, name, reader, run);
    if (was && inside(was.from, range)) continue;
    const now = bindingOf(writer, name, to.scope, to.run);
    if (was?.from !== now?.from || (now && now.from > to.at)) {
      refuse(say("move.notKnown", { name }));
    }
  }
}

/** What statements declare is free in a block they were not in. */
function checkFree(writer: Writer, statements: SyntaxNode[], scope: SyntaxNode, run: SyntaxNode) {
  for (const name of declaredIn(writer, statements)) checkVariable(writer, name, scope, run, []);
}

/** What a range declares is free where it goes, in each block between there and its own too. */
function checkFreeAt(writer: Writer, range: Range, to: Destination) {
  for (const name of declaredIn(writer, range.statements)) {
    const taken = bindingOf(writer, name, to.scope, to.run);
    if (taken && !inside(taken.from, range)) refuse(say("name.inRun", { name }));
  }
  // Out of its block, the names of the file count too: what follows may read them.
  if (!inside(to.scope.from, range.block)) checkFree(writer, range.statements, to.scope, to.run);
}

// --- What leaves a block -------------------------------------------------------------------

const FUNCTIONS = new Set([
  "ArrowFunction",
  "FunctionExpression",
  "FunctionDeclaration",
  "MethodDeclaration",
  "Property",
]);
const LOOPS = new Set(["ForStatement", "WhileStatement", "DoStatement"]);

/** What a return leaves (`function`), or a break or a continue (`loop`), of code at `node`. */
function leftBy(node: SyntaxNode, what: "function" | "loop") {
  for (let around = node.parent; around; around = around.parent) {
    if (FUNCTIONS.has(around.name) && (around.name !== "Property" || around.getChild("ParamList")))
      return around;
    if (what === "loop" && (LOOPS.has(around.name) || around.name === "SwitchStatement")) {
      return around;
    }
  }
  return undefined;
}

/** Whether statements hold a return, a break or a continue that leaves more than themselves. */
function leaving(statements: SyntaxNode[], what: "function" | "loop") {
  const names = what === "function" ? ["ReturnStatement"] : ["BreakStatement", "ContinueStatement"];
  return statements.some((statement) =>
    findAll(statement, (node) => names.includes(node.name)).some((node) => {
      const left = leftBy(node, what);
      return !left || !inside(left.from, statement);
    }),
  );
}

/** Whether the first scope is that of the second: the same function, the same loop. */
function leavesTheSame(from: SyntaxNode, to: SyntaxNode, what: "function" | "loop") {
  // From a node of the block itself: the block may be the body of what is left.
  const one = leftBy(from, what);
  const other = to.name === "SwitchStatement" && what === "loop" ? to : leftBy(to, what);
  return one !== undefined && other !== undefined && same(one, other);
}

/** The statements after `at` in a block, or in its case of a switch but a `break`. */
function statementsAfter(block: SyntaxNode, at: number) {
  const of = block.name === "SwitchBody" ? block.parent! : block;
  if (of.name !== "SwitchStatement") {
    return children(block).filter((statement) => statement.from >= at);
  }
  const own = switchCases(of).findLast(({ labels }) => labels[0]!.from < at);
  return (own?.statements ?? []).filter(
    (statement) => statement.from >= at && statement.name !== "BreakStatement",
  );
}

/**
 * Whether something runs after what goes at `to`: what follows in its block or its case, and what
 * follows a try once what it tries ends.
 */
function isFollowed(to: Destination, range: Range) {
  let { at } = to;
  let { block } = to;
  while (block) {
    if (statementsAfter(block, at).some((statement) => !inside(statement.from, range))) return true;
    const tried: SyntaxNode | null = block.parent;
    if (tried?.name !== "TryStatement") return false;
    at = tried.to;
    block = tried.parent ?? undefined;
  }
  return false;
}

/** Whether code at `to` always runs as a try ends: a return or a failure there hides its error. */
function inFinally(to: Destination) {
  if (to.clause === "finally") return true;
  for (let node: SyntaxNode | null = to.scope; node && !FUNCTIONS.has(node.name);) {
    if (node.name === "FinallyClause") return true;
    node = node.parent;
  }
  return false;
}

/** Why the parts of a range cannot be in a transaction, if one of them cannot (ADR 0062). */
function checkInTransaction(range: Range) {
  walkOutline(range.workflow.indexed.outline, (node) => {
    if (!inside(node.at.from, range)) return;
    if (node.kind === "rollback") refuse(say("problem.rollbackInTransaction"));
    if (
      node.kind === "sleep" ||
      node.kind === "wait" ||
      node.kind === "transaction" ||
      node.kind === "launch"
    ) {
      refuse(say(IN_TRANSACTION[node.kind]));
    }
  });
}

// --- The edits -----------------------------------------------------------------------------

/** Moves parts that follow each other, their comments with them; nothing when they are there. */
export function movePart(writer: Writer, edit: Extract<MoveEdit, { kind: "move" }>) {
  const range = rangeOf(writer, edit.at, edit.last);
  const { block, statements } = range;
  const to = destinationOf(writer, edit.place);
  if (!same(to.run, writer.runOf(range.workflow))) refuse(say("edit.notHere"));
  const within = to.block !== undefined && same(to.block, block);
  const before = children(block).findLast((statement) => statement.to <= statements[0]!.from);
  // Where they are already: nothing to write.
  if (within && to.at >= (before?.to ?? block.from) && to.at <= statements.at(-1)!.to) return;
  if (inside(to.at, range)) refuse(say("move.inItself"));
  if (!within && leaving(statements, "function") && !leavesTheSame(block, to.scope, "function")) {
    refuse(say("move.leaves"));
  }
  if (!within && leaving(statements, "loop") && !leavesTheSame(block, to.scope, "loop")) {
    refuse(say("move.leaves"));
  }
  const ends = ENDS.includes(statements.at(-1)!.name);
  if (ends && isFollowed(to, range)) refuse(say("move.endsBlock"));
  if (!within && (ends || leaving(statements, "function")) && inFinally(to)) {
    refuse(say("move.hidesError"));
  }
  const transaction = transactionAt(range.workflow, to.at);
  if (transaction && transactionAt(range.workflow, statements[0]!.from) !== transaction) {
    checkInTransaction(range);
  }
  checkReads(writer, range, to);
  checkReaders(
    writer,
    range,
    (reader) => to.block !== undefined && reader.from > to.at && inside(reader.from, to.block),
  );
  checkFreeAt(writer, range, to);
  const was = indentOf(writer.lineAt(statements[0]!.from).text);
  // One text for all the lines: `write` indents its first, the others are indented here.
  const text = reindented(writer, range.from, range.to, was, to.indent);
  removeLines(writer, range.from, range.to);
  to.write([text.slice(to.indent.length)]);
  // Code goes on after them on their last line: not in the comment that line may end with.
  const written = writer.changes.at(-1)!;
  const rest = writer.text.slice(written.to, writer.lineAt(written.to).to);
  if (range.to > statements.at(-1)!.to && rest.trim() !== "") written.insert += "\n";
}

/** Puts parts that follow each other in a new block, where they are. */
export function wrapParts(writer: Writer, edit: Extract<MoveEdit, { kind: "wrap" }>) {
  const range = rangeOf(writer, edit.at, edit.last);
  const { statements, workflow } = range;
  checkReaders(writer, range, () => false);
  const indent = indentOf(writer.lineAt(statements[0]!.from).text);
  let [opening, closing] = ["try {", `} catch {\n${indent}}`];
  if (edit.in !== "try") {
    // The function of the block: a return in it leaves the block only.
    if (leaving(statements, "function") || leaving(statements, "loop")) refuse(say("move.leaves"));
    if (edit.in === "transaction") {
      if (transactionAt(workflow, statements[0]!.from)) refuse(say("part.transactionNested"));
      checkInTransaction(range);
    }
    checkKey(edit.key);
    const key = freeKey(workflow, edit.key, prefixAt(workflow, statements[0]!.from));
    [opening, closing] = [`await ${edit.in}(${quoted(key)}, async () => {`, "});"];
    ensureImport(writer, edit.in, ENGINE_MODULE);
  }
  const text = reindented(writer, range.from, range.to, indent, indent + writer.unit);
  writer.change(range.from, range.to, `${indent}${opening}\n${text}\n${indent}${closing}`);
}

/** A key no part of the block has: `save`, else numbered from 2, as a new part is named. */
function freeKey(workflow: WorkflowIn, key: string, prefix: string) {
  const taken = new Set<string>();
  walkOutline(workflow.indexed.outline, (node) => {
    if ("key" in node && prefixOf(node) === prefix) taken.add(node.key);
  });
  let free = key;
  for (let number = 2; taken.has(free); number++) free = `${key}${number}`;
  return free;
}

/** Takes a group, a transaction or a try off its parts, which stay in its place. */
export function unwrapPart(writer: Writer, at: number) {
  const { node, workflow } = writer.part(at);
  if (node.kind !== "group" && node.kind !== "transaction" && node.kind !== "try") {
    return refuse(say("move.notBlock"));
  }
  const statement = statementOf(writer, at, node);
  const block = node.kind === "try" ? triedBy(statement) : workOf(writer, statement, at);
  const statements = children(block);
  if (node.kind !== "try" && leaving(statements, "function")) refuse(say("move.leaves"));
  checkFree(writer, statements, statement.parent ?? statement, writer.runOf(workflow));
  // A comment beside the block (`catch { /* told already */ }`) would go with it, unsaid.
  const beside = findAll(statement, (one) => one.name.endsWith("Comment")).some(
    (comment) => !inside(comment.from, block),
  );
  if (beside) refuse(say("move.comment"));
  if (!linesOf(writer, statement)) refuse(say("edit.notHere"));
  const inner = writer.text.slice(block.from + 1, block.to - 1);
  if (inner.trim() === "") {
    // The comments above it and after it stay, as they do when it holds something.
    const from = writer.lineAt(statement.from).from;
    const { to } = writer.lineAt(statement.to);
    if (writer.text.slice(statement.to, to).trim() === "") removeLines(writer, from, to);
    else writer.change(statement.from, statement.to, "");
  } else {
    const from = block.from + 1 + inner.search(/\S/);
    const to = block.from + 1 + inner.trimEnd().length;
    const indent = indentOf(writer.lineAt(statement.from).text);
    // Its first line whole, unless it is the one the block opens on.
    const line = writer.lineAt(from).from;
    const start = line > block.from ? line : from;
    const was = indentOf(writer.lineAt(statements[0]?.from ?? from).text);
    const text = reindented(writer, start, to, was, indent);
    writer.change(statement.from, statement.to, text.slice(indent.length));
  }
  dropUnusedImports(writer, [
    { from: statement.from, to: block.from },
    { from: block.to, to: statement.to },
  ]);
  return undefined;
}

/** The block a try tries: refused when its other blocks hold something, which would go. */
function triedBy(statement: SyntaxNode) {
  for (const clause of ["CatchClause", "FinallyClause"]) {
    const block = statement.getChild(clause)?.getChild("Block");
    if (block && children(block).length > 0) refuse(say("move.hasCatch"));
  }
  return statement.getChild("Block") ?? refuse(say("part.tryNoBlock"));
}

/** The block of the function of a group or a transaction, whose result nothing takes. */
function workOf(writer: Writer, statement: SyntaxNode, at: number) {
  if (statement.name !== "ExpressionStatement") refuse(say("move.resultUsed"));
  const call = writer.syntaxAt(at, "CallExpression");
  const body = functionParts(argumentsOf(call)[1], writer.source)?.body;
  return body?.name === "Block" ? body : refuse(say("part.groupExpression"));
}
