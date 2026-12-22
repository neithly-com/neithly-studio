import type { SyntaxNode } from "@lezer/common";

import { CALLER, CALLER_TYPE, contractOf } from "./caller-type";
import { syncImports } from "./edit-imports";
import { edited, imported } from "./edit-module";
import { addAfterLast } from "./edit-pass";
import { Refusal, refuse, type Writer } from "./edit-writer";
import { classes } from "./read-file";
import { say } from "./say";
import { argumentsOf, BINDS, findAll } from "./syntax";

// The signed-in user a route gives to its workflow (ADR 0069). The controller reads it with
// `@Caller()` and gives it after the input. The workflow says it can take it in what it
// implements, `WorkflowRun<Input, unknown, CurrentUser>`: its `run` takes `currentUser` once a
// value reads it (edit-pass.ts), since an unused parameter warns in the lint of the app.

export const USER_GUARD = "#src/apps/user.guard";

/** The names of the guard a file still has to import: a type is imported as one. */
const missingOf = (writer: Writer, names: readonly string[]) => {
  const known = imported(writer, USER_GUARD);
  return names.filter((name) => !known.includes(name.replace(/^type /, "")));
};

/** A parameter of a method: from its first decorator to the end of its type. */
interface Parameter {
  from: number;
  to: number;
  binding: SyntaxNode;
  decorators: SyntaxNode[];
}

export function parametersOf(list: SyntaxNode | null): Parameter[] {
  const found: Parameter[] = [];
  let decorators: SyntaxNode[] = [];
  let open = false;
  for (let node = list?.firstChild; node; node = node.nextSibling) {
    if (node.name === "Decorator") decorators.push(node);
    else if (BINDS.has(node.name) && !open) {
      found.push({
        from: decorators[0]?.from ?? node.from,
        to: node.to,
        binding: node,
        decorators,
      });
      decorators = [];
      open = true;
    } else if (node.name === ",") open = false;
    else if (open && node.name !== ")") found.at(-1)!.to = node.to;
  }
  return found;
}

/** Takes an item out of a list, with the comma before it, or after it when it is the first. */
function removeItem(writer: Writer, item: { from: number; to: number }) {
  const before = /,\s*$/.exec(writer.text.slice(0, item.from));
  const after = /^\s*,\s*/.exec(writer.text.slice(item.to));
  const from = before ? item.from - before[0].length : item.from;
  const to = before || !after ? item.to : item.to + after[0].length;
  writer.change(from, to, "");
  return { from, to };
}

/** The names a node reads, other than in `aside`. */
const readsIn = (writer: Writer, node: SyntaxNode, name: string, aside: readonly SyntaxNode[]) =>
  findAll(node, (read) => read.name === "VariableName" && writer.source.of(read) === name).some(
    (read) => !aside.some((one) => read.from >= one.from && read.to <= one.to),
  );

/** The call of a method of a controller that runs `workflow`: `this.workflows.run(X, …)`. */
const runOf = (writer: Writer, method: SyntaxNode, workflow: string) =>
  findAll(method, (node) => node.name === "CallExpression").find((call) => {
    const [first] = argumentsOf(call);
    return (
      first?.name === "VariableName" &&
      writer.source.of(first) === workflow &&
      writer.source.of(call.firstChild!).endsWith(".run")
    );
  });

/** The parameter of a method that `@Caller()` fills. */
export const callerIn = (writer: Writer, method: SyntaxNode) =>
  parametersOf(method.getChild("ParamList")).find(({ decorators }) =>
    decorators.some((decorator) => /^@Caller\b/.test(writer.source.of(decorator))),
  );

/** Gives the caller of a route to its workflow; what the method has to import for it. */
export function giveCaller(writer: Writer, method: SyntaxNode, workflow: string) {
  const run = runOf(writer, method, workflow);
  if (!run) return refuse(say("access.noRoute", { workflow }));
  const caller = callerIn(writer, method);
  if (!caller) {
    addAfterLast(
      writer,
      method.getChild("ParamList"),
      [`@Caller() ${CALLER}: ${CALLER_TYPE}`],
      true,
    );
  }
  if (argumentsOf(run).length === 2) {
    const name = caller ? writer.source.of(caller.binding) : CALLER;
    addAfterLast(writer, run.getChild("ArgList"), [name]);
  }
  return missingOf(writer, ["ForUser", ...(caller ? [] : ["Caller", `type ${CALLER_TYPE}`])]);
}

/** Takes the caller out of a route that no longer asks for one; what it took out. */
export function dropCaller(writer: Writer, method: SyntaxNode, workflow: string) {
  const caller = callerIn(writer, method);
  if (!caller) return [];
  const name = writer.source.of(caller.binding);
  const run = runOf(writer, method, workflow);
  const given = run
    ? argumentsOf(run)
        .slice(2)
        .find((argument) => writer.source.of(argument) === name)
    : undefined;
  if (readsIn(writer, method.getChild("Block")!, name, given ? [given] : [])) {
    refuse(say("access.callerRead", { name }));
  }
  return [removeItem(writer, caller), ...(given ? [removeItem(writer, given)] : [])];
}

/**
 * The file of the workflow of class `className` once it can take the signed-in user of its route,
 * or no longer does. Refused when its code reads the user it would lose, or when its class does not
 * say what it implements.
 */
export function withCaller(
  file: { path: string; text: string },
  className: string,
  wanted: boolean,
): { text: string } | { refused: string } {
  try {
    const [text] = edited(file.path, file.text, (writer) => {
      const declared = classes(writer.source).find(({ name }) => name === className);
      const contract = declared && contractOf(declared.node, writer.source);
      if (!wanted) {
        if (contract?.types[2]) forget(writer, declared!.body!, contract.types);
        return;
      }
      if (!contract) return refuse(say("access.noContract", { workflow: className }));
      const { node, types } = contract;
      if (types.length > 2) return;
      const missing = [...["unknown", "unknown"].slice(types.length), CALLER_TYPE].join(", ");
      const last = types.at(-1);
      if (last) writer.change(last.to, last.to, `, ${missing}`);
      else writer.change(node.to, node.to, `<${missing}>`);
      syncImports(writer, [], missingOf(writer, [`type ${CALLER_TYPE}`]), USER_GUARD);
    });
    return { text };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}

/** Takes the user out of what a workflow implements, and out of its `run` when nothing reads it. */
function forget(writer: Writer, body: SyntaxNode, types: readonly SyntaxNode[]) {
  const run = body.getChildren("MethodDeclaration").find((method) => {
    const name = method.getChild("PropertyDefinition");
    return name !== null && writer.source.of(name) === "run";
  });
  const caller = parametersOf(run?.getChild("ParamList") ?? null)[1];
  const removed: { from: number; to: number }[] = [];
  if (run && caller) {
    const names = findAll(
      run.getChild("ParamList")!,
      (node) => node.name === "VariableDefinition" && node.from >= caller.from,
    ).map((node) => writer.source.of(node));
    const read = names.find((name) => readsIn(writer, run.getChild("Block")!, name, []));
    if (read !== undefined) refuse(say("access.callerRead", { name: read }));
    removed.push(removeItem(writer, caller));
  }
  // `unknown` was only written to reach the third.
  const [, output, user] = types;
  const first = writer.source.of(output!) === "unknown" ? output! : user!;
  removed.push(removeItem(writer, { from: first.from, to: user!.to }));
  syncImports(writer, removed, [], USER_GUARD);
}
