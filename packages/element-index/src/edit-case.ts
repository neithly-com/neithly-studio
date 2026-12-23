import type { SyntaxNode } from "@lezer/common";

import type { CaseEdit } from "./edit";
import {
  checkExpression,
  indentOf,
  refuse,
  removeLines,
  restIsBlank,
  type Writer,
} from "./edit-writer";
import { say } from "./say";
import { children, switchCases } from "./syntax";
import { ENDS_A_CASE } from "./workflow";

// The cases of a switch (#920): one added, the value of one changed, one taken out. A case is a
// group of labels with its statements, as the reader groups them (`switchCases`).

/** Makes the edit of a case. */
export function editCase(writer: Writer, edit: CaseEdit) {
  writer.partOfKind(edit.at, edit.undo, "switch", say("case.notSwitch"));
  const statement = writer.syntaxAt(edit.at, "SwitchStatement");
  const groups = switchCases(statement);
  switch (edit.kind) {
    case "case-add":
      addCase(writer, statement, groups, edit.label);
      break;
    case "case-label": {
      const group = groups[edit.case] ?? refuse(say("case.gone"));
      const label = group.labels.filter((one) => one.name === "CaseLabel")[edit.label];
      const expression = label && expressionOf(label);
      if (!label || !expression) refuse(say("case.noLabel"));
      const text = edit.text.trim();
      checkExpression(text, say("valueName.caseLabel"));
      if (matched(writer, groups).some((one) => one.node !== label && one.text === text)) {
        refuse(say("case.duplicate"));
      }
      writer.change(expression.from, expression.to, text);
      break;
    }
    case "case-remove":
      removeCase(writer, groups[edit.case] ?? refuse(say("case.gone")));
  }
}

type Group = ReturnType<typeof switchCases>[number];

/** The expression a `case` label matches: what is between `case` and its colon. */
function expressionOf(label: SyntaxNode) {
  return children(label).find((node) => node.name !== "case" && node.name !== ":");
}

/** The values the labels of all the cases match, as written. */
function matched(writer: Writer, groups: Group[]) {
  return groups.flatMap((group) =>
    group.labels.flatMap((node) => {
      const expression = node.name === "CaseLabel" ? expressionOf(node) : undefined;
      return expression
        ? [{ node, text: writer.text.slice(expression.from, expression.to).trim() }]
        : [];
    }),
  );
}

/** Whether nothing after this statement runs in its case: it ends it, or a block that does. */
function ends(statement: SyntaxNode): boolean {
  if (ENDS_A_CASE.has(statement.name)) return true;
  if (statement.name !== "Block") return false;
  const last = children(statement)
    .filter((node) => !isPunctuation(node))
    .at(-1);
  return last !== undefined && ends(last);
}

const isPunctuation = (node: SyntaxNode) => node.name === "{" || node.name === "}";

function addCase(writer: Writer, statement: SyntaxNode, groups: Group[], label: string) {
  const text = label.trim();
  checkExpression(text, say("valueName.caseLabel"));
  if (matched(writer, groups).some((one) => one.text === text)) refuse(say("case.duplicate"));
  const { unit } = writer;
  const first = groups[0]?.labels[0];
  const indent = first
    ? indentOf(writer.lineAt(first.from).text)
    : indentOf(writer.lineAt(statement.from).text) + unit;
  const lines = (outer: string) => [`${outer}case ${text}:`, `${outer}${unit}break;`];
  const beforeDefault = groups.find((group) =>
    group.labels.some((one) => one.name === "DefaultLabel"),
  );
  const start = beforeDefault?.labels[0];
  if (start) {
    // Its own lines before `default`, or in line with it when the label shares its line.
    const line = writer.lineAt(start.from);
    if (writer.text.slice(line.from, start.from).trim() === "") {
      writer.change(line.from, line.from, `${lines(indentOf(line.text)).join("\n")}\n`);
    } else {
      writer.change(start.from, start.from, `case ${text}: break; `);
    }
    return;
  }
  const last = groups.at(-1);
  if (!last) {
    const open = statement.getChild("SwitchBody")?.firstChild;
    if (!open) refuse(say("case.gone"));
    writer.change(open.to, open.to, `\n${lines(indent).join("\n")}`);
    return;
  }
  // After the last case, which must end before another follows it.
  const tail = last.statements.at(-1) ?? last.labels.at(-1);
  if (!tail) refuse(say("case.gone"));
  const written: string[] = [];
  if (!last.statements.at(-1) || !ends(last.statements.at(-1) as SyntaxNode)) {
    written.push(`${indent}${unit}break;`);
  }
  written.push(...lines(indent));
  const at = restIsBlank(writer, tail.to) ? writer.lineAt(tail.to).to : tail.to;
  writer.change(at, at, `\n${written.join("\n")}`);
}

function holdsOnlyBreaks(statement: SyntaxNode): boolean {
  if (statement.name === "BreakStatement") return true;
  return (
    statement.name === "Block" &&
    children(statement)
      .filter((node) => !isPunctuation(node))
      .every(holdsOnlyBreaks)
  );
}

function removeCase(writer: Writer, group: Group) {
  // Only the `break` that ends it may be left: a part in it would go with it.
  // A case in braces (`case "a": { break; }`) is read as its inner statements, so it is here.
  if (!group.statements.every(holdsOnlyBreaks)) {
    refuse(say("case.notEmpty"));
  }
  const first = group.labels[0] as SyntaxNode;
  const last = group.statements.at(-1) ?? (group.labels.at(-1) as SyntaxNode);
  const line = writer.lineAt(first.from);
  const alone =
    writer.text.slice(line.from, first.from).trim() === "" && restIsBlank(writer, last.to);
  if (alone) {
    removeLines(writer, line.from, writer.lineAt(last.to).to);
    return;
  }
  const spaces = /^[ \t]*/.exec(writer.text.slice(last.to))?.[0].length ?? 0;
  writer.change(first.from, last.to + spaces, "");
}
