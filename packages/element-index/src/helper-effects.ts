import type { SyntaxNode } from "@lezer/common";

import { functionsApart } from "./checks";
import { classes, constants, importsOf } from "./read-file";
import { said } from "./say";
import { argumentsOf, children, findAll, importedBy, type Source, sourceOf } from "./syntax";
import type { Problem } from "./types";
import { calleeOf, pathOf } from "./workflow";

// The checks of `run` see `Date.now()` written in it, not the same call behind a helper: a function
// of the file, a method that is not a step, or a function imported from another file of the
// application. This reads those, and the functions each calls in its own file: two levels deep.

interface Helper {
  source: Source;
  node: SyntaxNode;
}

const EFFECTS = new Set(["Date.now", "Math.random", "crypto.randomUUID", "randomUUID"]);

const isEffect = (node: SyntaxNode, source: Source) => {
  if (node.name === "CallExpression") {
    return EFFECTS.has(pathOf(calleeOf(node), source)?.join(".") ?? "");
  }
  if (node.name !== "NewExpression") return false;
  const type = node.getChild("VariableName");
  return type !== null && source.of(type) === "Date" && argumentsOf(node).length === 0;
};

/** Whether calling `helper` with `given` arguments reads the clock or draws a random value. */
function hasEffect({ node, source }: Helper, given: number) {
  const found = findAll(node, (candidate) => isEffect(candidate, source));
  const parameters = node.getChild("ParamList");
  return found.some((effect) => {
    if (!parameters || effect.from < parameters.from || effect.to > parameters.to) return true;
    // A default: taken only when its argument is not given.
    // Only the commas between parameters: a type or an earlier default holds some too.
    let before = 0;
    for (let child = parameters.firstChild; child; child = child.nextSibling) {
      if (child.name === "," && child.to <= effect.from) before += 1;
    }
    return given <= before;
  });
}

/**
 * `hasEffect`, or one call further: a function or a method of the same file that reads the clock.
 * Those a helper imports in turn are not read.
 */
function reachesEffect(helper: Helper, given: number, methods: ReadonlyMap<string, Helper>) {
  if (hasEffect(helper, given)) return true;
  const { node, source } = helper;
  const functions = functionsOf(source);
  return findAll(node, (candidate) => candidate.name === "CallExpression").some((call) => {
    const path = pathOf(calleeOf(call), source);
    const next =
      path?.length === 1
        ? functions.get(path[0]!)
        : path?.length === 2 && path[0] === "this"
          ? methods.get(path[1]!)
          : undefined;
    return next !== undefined && hasEffect(next, argumentsOf(call).length);
  });
}

/** The functions a file declares at its top, by name. */
function functionsOf(source: Source) {
  const found = new Map<string, Helper>();
  for (const node of children(source.top)) {
    const declared =
      node.name === "ExportDeclaration" ? node.getChild("FunctionDeclaration") : node;
    const name =
      declared?.name === "FunctionDeclaration" ? declared.getChild("VariableDefinition") : null;
    if (declared && name) found.set(source.of(name), { source, node: declared });
  }
  for (const { name, value } of constants(source)) {
    if (value.name === "ArrowFunction" || value.name === "FunctionExpression") {
      found.set(name, { source, node: value });
    }
  }
  return found;
}

const memberName = (member: SyntaxNode, source: Source) => {
  const name = member.getChild("PropertyDefinition");
  return name ? source.of(name) : undefined;
};

/**
 * The calls of `run` to a helper that reads the clock or draws a random value, as the problems of
 * the editor. `imported` gives the text of the files the workflow imports, by their specifier.
 */
export function hiddenEffects(
  workflow: { path: string; text: string },
  imported: ReadonlyMap<string, string>,
): Problem[] {
  const source = sourceOf(workflow.text);
  const helpers = functionsOf(source);
  const specifiers = importsOf(source);
  for (const declaration of source.top.getChildren("ImportDeclaration")) {
    for (const node of importedBy(declaration)) {
      const name = source.of(node);
      const text = imported.get(specifiers[name] ?? "");
      if (text === undefined) continue;
      // `import { stamp as now }`: declared as `stamp` there, called as `now` here.
      const exported = node.prevSibling?.name === "as" ? node.prevSibling.prevSibling : null;
      const helper = functionsOf(sourceOf(text)).get(exported ? source.of(exported) : name);
      if (helper) helpers.set(name, helper);
    }
  }

  const problems: Problem[] = [];
  for (const klass of classes(source)) {
    const methods = klass.body ? children(klass.body) : [];
    const run = methods.find((member) => memberName(member, source) === "run");
    if (!run) continue;
    // A method with a decorator is a step: what it does is recorded.
    const plain = new Map<string, Helper>();
    for (const member of methods) {
      const name = memberName(member, source);
      if (name && name !== "run" && member.getChildren("Decorator").length === 0) {
        plain.set(name, { source, node: member });
      }
    }
    // As the checks of `run`: a step's function, or any function kept for later, is not replayed.
    const body = run.getChild("Block") ?? run;
    const apart = functionsApart(body, { source, imports: specifiers });
    const replayed = (node: SyntaxNode) =>
      !apart.some((fn) => fn.from <= node.from && node.to <= fn.to);
    for (const call of findAll(body, (node) => node.name === "CallExpression").filter(replayed)) {
      const path = pathOf(calleeOf(call), source);
      const name = path?.at(-1);
      if (!path || name === undefined) continue;
      const helper =
        path.length === 1
          ? helpers.get(name)
          : path.length === 2 && path[0] === "this"
            ? plain.get(name)
            : undefined;
      // `this.x` in an imported function is nothing of this class.
      const methods = helper?.source === source ? plain : new Map<string, Helper>();
      if (helper && reachesEffect(helper, argumentsOf(call).length, methods)) {
        problems.push({
          severity: "error",
          code: "effect-outside-step",
          ...said("problem.effectInRun", { name: `${name}()` }),
          path: workflow.path,
          at: source.at(call),
        });
      }
    }
  }
  return problems;
}
