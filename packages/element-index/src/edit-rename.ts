import type { SyntaxNode } from "@lezer/common";

import {
  checkMethodName,
  checkSiblings,
  checkVariable,
  prefixesOf,
  prefixOf,
  visibleNames,
} from "./edit-names";
import { setOption } from "./edit-options";
import { referencesTo } from "./edit-remove";
import {
  checkIdentifier,
  checkKey,
  IDENTIFIER,
  quoted,
  refuse,
  statementOf,
  type Writer,
} from "./edit-writer";
import type { WorkflowIn } from "./read-file";
import { say } from "./say";
import { argumentsOf, children, findAll, readsName } from "./syntax";
import type { KeyedNode } from "./types";

// Renaming a part: the method of a step written as one, with its calls and the undo that names
// it; or the key of a step written in place, a group, a transaction, a sleep or a wait.

export function renamePart(writer: Writer, at: number, undo: boolean | undefined, name: string) {
  const { node, workflow } = writer.part(at, undo);
  if (!("key" in node)) refuse(say("rename.noName"));
  if (name === node.key) return;
  if (node.kind === "step" && node.calls) {
    refuse(say("rename.inFunction"));
  }
  if (node.kind === "step" && node.database && !node.method && !workflow.body) {
    // A query written in a route: the name is the variable that keeps its rows.
    checkIdentifier(name);
    const statement = statementOf(writer, at, node);
    const call = findAll(statement, (each) => each.name === "CallExpression")[0];
    if (!call) refuse(say("rename.keyInCode"));
    renameResults(writer, workflow, [call], node.key, name);
    return;
  }
  if (node.kind === "step" && node.method) {
    writer.classOf(workflow);
    checkMethodName(writer, workflow, name);
    const step = writer.stepAt(workflow, node.method);
    const methodName = step.node.getChild("PropertyDefinition");
    if (!methodName) refuse(say("rename.method"));
    if (step.settings.has("key")) {
      refuse(say("rename.ownKey"));
    }
    const methodAt = node.method.from;
    const calls = (other: KeyedNode) => other.kind === "step" && other.method?.from === methodAt;
    checkSiblings(workflow, name, prefixesOf(workflow, calls), calls);
    const { members, undos } = referencesTo(writer, workflow, step.name);
    writer.change(methodName.from, methodName.to, name);
    for (const member of members) {
      const property = member.lastChild;
      if (property) writer.change(property.from, property.to, name);
    }
    for (const value of undos) writer.change(value.from, value.to, quoted(name));
    // The row a step gives is kept under the name of its method: `const label = await
    // this.label()`. It follows, with every place that reads it.
    const callsOf = members.flatMap((member) => (member.parent ? [member.parent] : []));
    renameResults(writer, workflow, callsOf, node.key, name);
    renameOutputTypes(writer, workflow, node.key, name);
    return;
  }
  checkKey(name);
  checkSiblings(workflow, name, [prefixOf(node)], (other) => other === node);
  const call = writer.syntaxAt(at, "CallExpression");
  switch (node.kind) {
    case "step":
    case "group":
    case "transaction": {
      const first = argumentsOf(call)[0];
      if (!first || first.name !== "String") {
        refuse(say("rename.keyInCode"));
      }
      writer.change(first.from, first.to, quoted(name));
      renameResults(writer, workflow, [call], node.key, name);
      return;
    }
    case "sleep":
    case "wait": {
      const key = writer.source.properties(argumentsOf(call)[1]).get("key");
      if (key && key.name !== "String") {
        refuse(say("rename.keyInCode"));
      }
      setOption(writer, call, 1, "key", quoted(name));
      renameResults(writer, workflow, [call], node.key, name);
      return;
    }
  }
}

/**
 * The variable that keeps what a part gives (`const label = await this.label()`, `const delivered
 * = await waitFor(…, { key: "delivered" })`), renamed with the part when it bears the part's old
 * name, and with it every place that reads it: a value, a condition, the list of a loop, a
 * `return`, the code of a step. A variable the person named otherwise keeps its name, and so does
 * one when the new name is not an identifier (a key may be a text): the code stays as it was, and
 * valid.
 */
function renameResults(
  writer: Writer,
  workflow: WorkflowIn,
  calls: SyntaxNode[],
  from: string,
  to: string,
) {
  if (!IDENTIFIER.test(from) || !IDENTIFIER.test(to)) return;
  const { source } = writer;
  for (const call of calls) {
    const declaration = call.parent?.name === "AwaitExpression" ? call.parent.parent : call.parent;
    if (declaration?.name !== "VariableDeclaration") continue;
    // Only `const name = …`: a pattern binds several names, none of them the step's.
    const definition = declaration.getChild("VariableDefinition");
    if (!definition || source.of(definition) !== from) continue;
    const scope = declaration.parent;
    if (!scope) continue;
    // Another variable of that name in the block (a callback's parameter, a loop's own) would be
    // read as this one, or hide it: the variable stays as it is.
    const named = (name: string) =>
      findAll(
        scope,
        (node) =>
          node.name === "VariableDefinition" &&
          node.from !== definition.from &&
          source.of(node) === name,
      );
    if (named(from).length > 0) continue;
    if (named(to).length > 0) refuse(say("name.inRun", { name: to }));
    checkVariable(writer, to, scope, workflow.run ?? source.top, []);
    if (visibleNames(writer, scope, workflow.run ?? source.top).has(to)) {
      refuse(say("name.inRun", { name: to }));
    }
    writer.change(definition.from, definition.to, to);
    for (const read of findAll(
      scope,
      (node) => node.from >= declaration.to && readsName(node) && source.of(node) === from,
    )) {
      // `{ label }` says its key and its value in one: the key stays.
      writer.change(read.from, read.to, read.name === "VariableName" ? to : `${from}: ${to}`);
    }
  }
}

/**
 * A step that is passed what another gave types it `StepOutput<Class, "method">` or
 * `Awaited<ReturnType<Class["method"]>>`, the method named in a string: the string follows the
 * method, or the type would name nothing.
 */
function renameOutputTypes(writer: Writer, workflow: WorkflowIn, from: string, to: string) {
  const { source } = writer;
  const klass = workflow.body?.parent?.getChild("VariableDefinition");
  if (!workflow.body || !klass) return;
  const className = source.of(klass);
  for (const type of findAll(
    workflow.body,
    (node) =>
      node.name === "ParameterizedType" &&
      node.getChild("TypeName") !== null &&
      source.of(node.getChild("TypeName") as SyntaxNode) === "StepOutput",
  )) {
    const [first, second] = children(type.getChild("TypeArgList") ?? type).filter(
      (argument) => argument.name === "TypeName" || argument.name === "LiteralType",
    );
    const literal = second?.getChild("String");
    if (first && literal && source.of(first) === className && source.string(literal) === from) {
      writer.change(literal.from, literal.to, quoted(to));
    }
  }
  // `Class["label"]`, as `Awaited<ReturnType<Class["label"]>>` types what a step is passed.
  for (const type of findAll(workflow.body, (node) => node.name === "IndexedType")) {
    const object = type.getChild("TypeName");
    const literal = type.getChild("LiteralType")?.getChild("String");
    if (object && literal && source.of(object) === className && source.string(literal) === from) {
      writer.change(literal.from, literal.to, quoted(to));
    }
  }
}
