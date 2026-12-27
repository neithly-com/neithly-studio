import type { SyntaxNode } from "@lezer/common";

import { checkHiddenSteps } from "./hidden-steps";
import { CHANGING, endlessLoop, LOOPS } from "./loops";
import { said, type Said, type SayKey } from "./say";
import { argumentsOf, children, findAll, type Source } from "./syntax";
import type { BlockCall, Problem } from "./types";
import {
  calleeOf,
  type ClassInfo,
  functionParts,
  isFunctionField,
  nodeCallOf,
  pathOf,
  primitiveCall,
  stepCall,
} from "./workflow";

// What the engine cannot see, and the reader can (ADR 0023): the code of `run` is replayed at each
// resumption, a class serves all its runs, and the engine makes one step at a time.

interface Checked {
  path: string;
  source: Source;
  imports: Record<string, string>;
  klass: ClassInfo;
  problems: Problem[];
  /** The slug the decorator of the workflow gives it, when the class is one. */
  slug?: string | undefined;
}

function report(
  checked: Checked,
  severity: Problem["severity"],
  code: string,
  words: Said,
  node: SyntaxNode,
) {
  checked.problems.push({
    severity,
    code,
    ...words,
    path: checked.path,
    at: checked.source.at(node),
  });
}

/** Whether `inner` lies in `outer`. */
const within = (inner: SyntaxNode, outer: SyntaxNode) =>
  inner.from >= outer.from && inner.to <= outer.to;

/** The ancestors of a node up to `top`, the nearest first. */
function ancestors(node: SyntaxNode, top: SyntaxNode) {
  const found: SyntaxNode[] = [];
  for (let parent = node.parent; parent && parent.from >= top.from; parent = parent.parent) {
    found.push(parent);
    if (parent.from === top.from && parent.to === top.to) break;
  }
  return found;
}

/** A call that starts something the engine records: a step, a pause, a wait, an emission. */
function engineCall(node: SyntaxNode, checked: Checked) {
  return (
    stepCall(node, checked.source, checked.klass) !== undefined ||
    primitiveCall(node, checked.source, checked.imports) !== undefined
  );
}

/**
 * The functions defined in `run` whose code is not the code of the workflow as it replays: a step's
 * function, a helper that makes one, a callback kept for later. The body of a `group(…)` or of a
 * `transaction(…)` is the code of the workflow, run at each replay.
 */
export function functionsApart(body: SyntaxNode, checked: Pick<Checked, "source" | "imports">) {
  const { source } = checked;
  const replayed = findAll(body, (node) => node.name === "CallExpression").flatMap((call) =>
    ["group", "transaction"].includes(primitiveCall(call, source, checked.imports) ?? "")
      ? argumentsOf(call).slice(1, 2)
      : [],
  );
  return findAll(body, (node) =>
    ["ArrowFunction", "FunctionExpression", "FunctionDeclaration"].includes(node.name),
  ).filter((fn) => !replayed.some((kept) => kept.from === fn.from && kept.to === fn.to));
}

/** The functions of steps written in place: the second argument of `step(…)`. */
function stepFunctions(body: SyntaxNode, checked: Checked) {
  return findAll(body, (node) => node.name === "CallExpression").flatMap((call) => {
    const isStep = primitiveCall(call, checked.source, checked.imports) === "step";
    const fn = isStep ? argumentsOf(call)[1] : undefined;
    return fn && functionParts(fn, checked.source) ? [fn] : [];
  });
}

const NONDETERMINISTIC = new Map([
  ["Date.now", "Date.now()"],
  ["Math.random", "Math.random()"],
  ["crypto.randomUUID", "crypto.randomUUID()"],
  ["randomUUID", "randomUUID()"],
  ["fetch", "fetch()"],
  ["httpRequest", "httpRequest()"],
]);

/** The code of `run`: replayed at each resumption, awaiting one step at a time. */
function checkRun(run: SyntaxNode, checked: Checked) {
  const body = run.getChild("Block") ?? run.lastChild;
  if (!body) return;
  const { source } = checked;
  const apart = functionsApart(body, checked);
  const replayed = (node: SyntaxNode) => !apart.some((fn) => within(node, fn));
  // A step started from a callback is still a step of the run: only the functions of steps are apart.
  const steps = stepFunctions(body, checked);
  const outsideSteps = (node: SyntaxNode) => !steps.some((fn) => within(node, fn));

  for (const node of findAll(body, (candidate) =>
    ["CallExpression", "NewExpression", "MemberExpression"].includes(candidate.name),
  ).filter(replayed)) {
    if (node.name === "NewExpression") {
      const type = node.getChild("VariableName");
      const args = node.getChild("ArgList");
      if (type && source.of(type) === "Date" && (!args || argumentsOf(node).length === 0)) {
        report(checked, "error", "effect-outside-step", said("problem.newDate"), node);
      }
      continue;
    }
    if (node.name === "MemberExpression") {
      // `this.db`: a read or a write that the replay does again.
      const path = pathOf(node, source);
      if (path?.length === 2 && path[1] === "db" && node.parent?.name === "MemberExpression") {
        report(
          checked,
          "error",
          "effect-outside-step",
          said("problem.databaseInRun", { name: path.join(".") }),
          node,
        );
      }
      continue;
    }
    const path = pathOf(calleeOf(node), source);
    const name = path?.join(".");
    const effect = name === undefined ? undefined : NONDETERMINISTIC.get(name);
    if (effect) {
      report(
        checked,
        "error",
        "effect-outside-step",
        said("problem.effectInRun", { name: effect }),
        node,
      );
      continue;
    }
    if (
      path?.length === 3 &&
      path[0] === "this" &&
      checked.klass.fields.has(path[1] as string) &&
      !isFunctionField(checked.klass.fields.get(path[1] as string)) &&
      path[1] !== "db"
    ) {
      report(
        checked,
        "warning",
        "service-outside-step",
        said("problem.serviceInRun", { name: name ?? "" }),
        node,
      );
    }
  }

  for (const call of findAll(body, (candidate) => candidate.name === "CallExpression").filter(
    outsideSteps,
  )) {
    if (!engineCall(call, checked)) continue;
    const text = source.of(call).replaceAll(/\s+/g, " ").slice(0, 60);
    if (call.parent?.name === "ExpressionStatement") {
      report(
        checked,
        "error",
        "step-not-awaited",
        said("problem.notAwaited", { call: text }),
        call,
      );
    }
    const together = ancestors(call, body).find((parent) => {
      const callee =
        parent.name === "CallExpression" ? pathOf(calleeOf(parent), source) : undefined;
      return callee?.[0] === "Promise" && callee.length === 2;
    });
    if (together) {
      report(
        checked,
        "error",
        "step-not-awaited",
        said("problem.together", {
          call: text,
          name: pathOf(calleeOf(together), source)?.join(".") ?? "",
        }),
        call,
      );
    }
    if (
      primitiveCall(call, source, checked.imports) === "rollback" &&
      !ancestors(call, body).some((parent) => parent.name === "CatchClause")
    ) {
      report(checked, "error", "rollback-outside-catch", said("problem.rollback"), call);
    }
  }

  // A throw of the run itself (#503): the engine records a failure only from a step, or as
  // `new WorkflowError(…)`, which the generated guards write. Another one is replayed with the code.
  for (const thrown of findAll(body, (candidate) => candidate.name === "ThrowStatement").filter(
    (node) => replayed(node) && outsideSteps(node),
  )) {
    const value = thrown.getChild("NewExpression");
    const type = value?.getChild("VariableName");
    if (type && source.of(type) === "WorkflowError") continue;
    report(checked, "warning", "throw-outside-step", said("problem.throwInRun"), thrown);
  }

  for (const clause of findAll(body, (candidate) => candidate.name === "CatchClause")) {
    for (const test of findAll(clause, (candidate) => candidate.name === "BinaryExpression")) {
      const [, operator, type] = children(test);
      if (operator?.name !== "instanceof" || !type || source.of(type) === "WorkflowError") continue;
      report(
        checked,
        "warning",
        "instanceof-around-step",
        said("problem.instanceof", { type: source.of(type) }),
        test,
      );
    }
  }

  // A step's function is plain code: only the loops of the run are parts of the workflow.
  for (const loop of findAll(body, (node) => LOOPS.includes(node.name)).filter(
    (node) => replayed(node) && outsideSteps(node),
  )) {
    const endless = endlessLoop(loop, run, source);
    if (!endless) continue;
    // The engine cuts a run by its steps: a loop that makes none is cut by nothing.
    const makesSteps = findAll(loop, (node) => node.name === "CallExpression").some((call) =>
      engineCall(call, checked),
    );
    const words = said(`problem.loop.${endless}${makesSteps ? "Cut" : ""}`);
    report(checked, "warning", "endless-loop", words, loop.firstChild ?? loop);
  }

  checkHiddenSteps(
    body,
    checked,
    (call) => engineCall(call, checked),
    (node) => replayed(node) && outsideSteps(node),
  );
  checkTransactions(run, body, checked);
}

/** An address with nothing but its scheme, as a new HTTP call is written. */
const NO_ADDRESS = /^\s*(https?:\/\/)?\s*$/i;

/** The HTTP calls of some code that have no address. */
function checkAddresses(node: SyntaxNode, checked: Checked) {
  const { source } = checked;
  for (const call of findAll(node, (candidate) => candidate.name === "CallExpression")) {
    if (pathOf(calleeOf(call), source)?.join(".") !== "httpRequest") continue;
    const options = argumentsOf(call)[0];
    // `httpRequest(options)`, `{ ...defaults }`: the address may come from there.
    if (options?.name !== "ObjectExpression" || options.getChild("Spread")) continue;
    const entries = source.options(options);
    const url = entries.get("url");
    const written = url ? source.string(url) : "";
    if (written !== undefined && NO_ADDRESS.test(written)) {
      report(checked, "warning", "http-no-address", said("problem.noAddress"), call);
    }
  }
}

/** What the engine refuses in a transaction, each with the sentence that says why (ADR 0062). */
const REFUSED_IN_TRANSACTION = new Map<string, { code: string; key: SayKey }>([
  ["sleep", { code: "pause-in-transaction", key: "problem.pauseInTransaction" }],
  ["waitFor", { code: "pause-in-transaction", key: "problem.waitInTransaction" }],
  ["launch", { code: "launch-in-transaction", key: "problem.launchInTransaction" }],
  ["rollback", { code: "rollback-in-transaction", key: "problem.rollbackInTransaction" }],
  ["transaction", { code: "transaction-in-transaction", key: "problem.nestedTransaction" }],
]);

/** Whether some code calls a service over HTTP itself. */
export const callsHttp = (node: SyntaxNode, source: Source) =>
  findAll(node, (candidate) => candidate.name === "CallExpression").some((call) => {
    const path = pathOf(calleeOf(call), source);
    return path?.length === 1 && ["httpRequest", "fetch"].includes(path[0] as string);
  });

/** The step a call makes, when its code is in this file: a method of the class, or in place. */
function stepHere(call: SyntaxNode, { source, klass, imports }: Checked) {
  if (primitiveCall(call, source, imports) === "step") {
    const [key, fn, options] = argumentsOf(call);
    return {
      name: source.string(key) ?? "step",
      body: functionParts(fn, source)?.body,
      settings: source.properties(options),
    };
  }
  const called = stepCall(call, source, klass);
  return called && !("field" in called) ? klass.steps.get(called.method) : undefined;
}

const CHANGES = new Set([
  "AssignmentExpression",
  "PostfixExpression",
  "UnaryExpression",
  "CallExpression",
]);

const PATTERNS = new Set(["ArrayPattern", "ObjectPattern"]);

const definitionsIn = (node: SyntaxNode) =>
  findAll(node, (candidate) => candidate.name === "VariableDefinition");

/** Whether a definition of the grammar is one: not the target of `[a, b] = …`. */
function declares(definition: SyntaxNode) {
  let pattern = definition;
  while (pattern.parent && /Pattern/.test(pattern.parent.name)) pattern = pattern.parent;
  return pattern.parent?.name !== "AssignmentExpression";
}

/**
 * The variables an expression changes: assigned, destructured into, counted, or a list added to.
 * `ofRun` are those `run` declares: a method of anything else, `cart.add(…)` of a service that is
 * imported, says nothing of a variable.
 */
function changedBy(node: SyntaxNode, source: Source, ofRun: ReadonlySet<string>): string[] {
  const nameOf = (target: SyntaxNode | null) => pathOf(target, source)?.slice(0, 1) ?? [];
  switch (node.name) {
    case "UnaryExpression":
      return /^(\+\+|--)/.test(source.of(node)) ? nameOf(node.lastChild) : [];
    // `x++`, not `x!`, which only reads it.
    case "PostfixExpression":
      return node.lastChild?.name === "ArithOp" ? nameOf(node.firstChild) : [];
    case "CallExpression": {
      const path = pathOf(calleeOf(node), source) ?? [];
      const [name = ""] = path;
      // `db.delete(…)` is a query, whatever `run` calls `db`.
      const changes = name !== "db" && ofRun.has(name) && CHANGING.has(path.at(-1) ?? "");
      return changes ? [name] : [];
    }
    default: {
      const target = node.firstChild;
      // `[a, b] = …`: the grammar names definitions there what are assignments.
      return target && PATTERNS.has(target.name)
        ? definitionsIn(target).map((name) => source.of(name))
        : nameOf(target);
    }
  }
}

/** Where a variable declared there can be read: its block, its loop or its function. */
function scopeOf(definition: SyntaxNode) {
  const scopes = ["Block", "ForStatement", "ArrowFunction", "FunctionExpression"];
  let scope = definition;
  while (scope.parent && !scopes.includes(scope.name)) scope = scope.parent;
  return scope;
}

/** The functions given to the `transaction(…)` calls of a `run`: what each block holds. */
function blocksOf(calls: readonly SyntaxNode[], { source, imports }: Omit<Checked, "problems">) {
  return calls.flatMap((call) => {
    if (primitiveCall(call, source, imports) !== "transaction") return [];
    const fn = argumentsOf(call)[1];
    return fn && functionParts(fn, source) ? [fn] : [];
  });
}

/** The calls of a node of an extension in some code, `BasicAuth.hashPassword({ … })`. */
export function nodeCallsIn(node: SyntaxNode, source: Source, imports: Record<string, string>) {
  return findAll(node, (candidate) => candidate.name === "CallExpression").flatMap((call) => {
    const found = nodeCallOf(call, source, imports);
    return found ? [found] : [];
  });
}

/**
 * The steps the blocks of a `run` call whose code is, in part or whole, in another file: a step of
 * a function, or one that runs a node. The project says what they do (`project.ts`).
 */
export function blockCalls(run: SyntaxNode, checked: Omit<Checked, "problems">): BlockCall[] {
  const { source, klass, imports } = checked;
  const calls = findAll(run, (node) => node.name === "CallExpression");
  const blocks = blocksOf(calls, checked);
  return calls
    .filter((call) => blocks.some((block) => within(call, block)))
    .flatMap((call): BlockCall[] => {
      const at = source.at(call);
      const called = stepCall(call, source, klass);
      if (called && "field" in called) {
        const { field, method, reference } = called;
        return [{ at, step: `${field}.${method}`, function: { reference, method } }];
      }
      const step = stepHere(call, { ...checked, problems: [] });
      // What calls a service itself is told where it is read, once.
      if (!step?.body || callsHttp(step.body, source)) return [];
      return nodeCallsIn(step.body, source, imports).map((node) => ({ at, step: step.name, node }));
    });
}

/** The blocks `transaction(…)` of `run`: what cannot be in one, and what has no effect there. */
function checkTransactions(run: SyntaxNode, body: SyntaxNode, checked: Checked) {
  const { source } = checked;
  const calls = findAll(body, (node) => node.name === "CallExpression");
  const blocks = blocksOf(calls, checked);
  // Its parameters too: `run({ ids })` then `ids.push(…)` in a block loses it just the same.
  const parameters = run.getChild("ParamList");
  const ofRun = new Set(
    [...(parameters ? definitionsIn(parameters) : []), ...definitionsIn(body).filter(declares)].map(
      (node) => source.of(node),
    ),
  );
  // A lock lasts until the end of its transaction: outside of one it would be let go at once.
  for (const call of calls) {
    if (
      primitiveCall(call, source, checked.imports) === "lock" &&
      !blocks.some((block) => within(call, block))
    ) {
      report(
        checked,
        "error",
        "lock-outside-transaction",
        said("problem.lockOutsideTransaction"),
        call,
      );
    }
  }
  for (const block of blocks) {
    // A block in a block is refused itself: what it holds is said once, of the inner one.
    const inner = blocks.filter((other) => other !== block && within(other, block));
    const ofBlock = (node: SyntaxNode) =>
      within(node, block) && !inner.some((other) => within(node, other));

    for (const call of calls.filter(ofBlock)) {
      const refused = REFUSED_IN_TRANSACTION.get(
        primitiveCall(call, source, checked.imports) ?? "",
      );
      if (refused) {
        report(checked, "error", refused.code, said(refused.key), call);
        continue;
      }
      const step = stepHere(call, checked);
      if (!step) continue;
      // A step in a transaction of its own is told so where it is written, by checkSteps.
      const transactional = source.literal(step.settings.get("transactional")) === true;
      if (!transactional && step.body && callsHttp(step.body, source)) {
        const words = said("problem.httpInBlock", { step: step.name });
        report(checked, "warning", "http-in-transaction", words, call);
      }
      const attempts = step.settings.get("attempts");
      if (attempts && source.literal(attempts) !== 1) {
        const words = said("problem.attemptsInBlock", { step: step.name });
        report(checked, "warning", "attempts-in-transaction", words, call);
      }
    }

    // A replay of a block that failed does not run it again: the variable would have no value.
    const own = definitionsIn(block)
      .filter(declares)
      .map((node) => ({
        name: source.of(node),
        scope: scopeOf(node),
      }));
    for (const node of findAll(block, (candidate) => CHANGES.has(candidate.name)).filter(ofBlock)) {
      for (const name of changedBy(node, source, ofRun)) {
        if (name === "this") continue;
        if (own.some((one) => one.name === name && within(node, one.scope))) continue;
        const words = said("problem.assignedInTransaction", { name });
        report(checked, "warning", "assigned-in-transaction", words, node);
      }
    }
  }
}

/** The methods called only from a `transaction(…)`, which makes every step in it transactional. */
function stepsOfTransactions(body: SyntaxNode, { source, klass, imports }: Checked) {
  const calls = findAll(body, (node) => node.name === "CallExpression");
  const blocks = calls.filter((call) => primitiveCall(call, source, imports) === "transaction");
  const inside = new Set<string>();
  const outside = new Set<string>();
  for (const call of calls) {
    const called = stepCall(call, source, klass);
    if (!called || "field" in called) continue;
    (blocks.some((block) => within(call, block)) ? inside : outside).add(called.method);
  }
  // What undoes a step is called by the engine, out of any block.
  for (const step of klass.steps.values()) {
    const undo = source.string(step.settings.get("undo"));
    if (undo !== undefined) outside.add(undo);
  }
  return inside.difference(outside);
}

/**
 * What a write of a step does when the process stops after it and before the step is recorded, and
 * the step runs again: an insert adds its row twice, an update that computes from the column (a
 * `sql` expression) changes it twice. A delete, or an update that sets a value, ends the same, and
 * an insert that names what to do on a conflict is harmless: nothing is said of those.
 */
function repeatedWrite(
  call: SyntaxNode,
  method: string | undefined,
  source: Source,
): "insert" | "change" | undefined {
  if (method !== "insert" && method !== "update") return undefined;
  // The whole chain the call starts: `.values(…)`, `.onConflictDoNothing()`, `.set(…)`.
  let chain = call;
  while (chain.parent && ["MemberExpression", "CallExpression"].includes(chain.parent.name)) {
    chain = chain.parent;
  }
  const text = source.of(chain);
  if (method === "insert") return /\.onConflict/.test(text) ? undefined : "insert";
  // Only what `.set(…)` gives counts: a `sql` in `.where(…)` still sets a value.
  const set = /\.set\(([\s\S]*?)(?:\)\s*\.where\(|$)/.exec(text)?.[1] ?? "";
  return /\bsql\b/.test(set) ? "change" : undefined;
}

/** The steps written as methods: what each one calls, writes, and what undoes it. */
function checkSteps(className: string, body: SyntaxNode | null, checked: Checked) {
  const { source, klass } = checked;
  const ofTransactions = body ? stepsOfTransactions(body, checked) : new Set<string>();
  // The workflow « New person » is called in the request, over the transaction of the extension
  // that signs the person up (ADR 0097): it is never replayed, so a lone insert cannot be doubled.
  // Known by the slug of its decorator until the decorator can say it (#2317).
  const calledInRequest = checked.slug === "new-person";
  for (const step of klass.steps.values()) {
    const undo = source.string(step.settings.get("undo"));
    if (undo !== undefined && !klass.methods.has(undo)) {
      report(
        checked,
        "error",
        "undo-unknown",
        said("problem.undoUnknown", { step: step.name, undo, class: className }),
        step.settings.get("undo") as SyntaxNode,
      );
    }
    if (!step.body) continue;
    const transactional = source.literal(step.settings.get("transactional")) === true;
    for (const call of findAll(step.body, (node) => node.name === "CallExpression")) {
      const primitive = primitiveCall(call, source, checked.imports);
      if (primitive && primitive !== "emit") {
        report(
          checked,
          "error",
          "primitive-in-step",
          said("problem.primitiveInStep", { step: step.name, name: primitive }),
          call,
        );
        continue;
      }
      const inner = stepCall(call, source, klass);
      if (inner) {
        const name = "field" in inner ? `${inner.field}.${inner.method}` : inner.method;
        report(
          checked,
          "warning",
          "step-in-step",
          said("problem.stepInStep", { step: step.name, name }),
          call,
        );
        continue;
      }
      const path = pathOf(calleeOf(call), source);
      const method = path?.at(-1);
      const onDb =
        path !== undefined && (path[0] === "db" || (path[0] === "this" && path[1] === "db"));
      const repeated =
        !transactional && !ofTransactions.has(step.name) && onDb && !calledInRequest
          ? repeatedWrite(call, method, source)
          : undefined;
      if (repeated) {
        report(
          checked,
          "warning",
          "db-write-not-transactional",
          said(repeated === "insert" ? "problem.insertTwice" : "problem.changeTwice", {
            step: step.name,
          }),
          call,
        );
      }
      if (
        transactional &&
        path?.length === 1 &&
        ["httpRequest", "fetch"].includes(path[0] as string)
      ) {
        report(
          checked,
          "warning",
          "http-in-transaction",
          said("problem.httpInBlock", { step: step.name }),
          call,
        );
      }
    }
  }
}

/** Where `@Step` stands on something that is not a method of the class. */
function checkPlacements(body: SyntaxNode, checked: Checked) {
  const { source } = checked;
  const decorated = (node: SyntaxNode) =>
    node.getChildren("Decorator").some((decorator) => {
      const callee = decorator.getChild("CallExpression")?.firstChild;
      return callee?.name === "VariableName" && source.of(callee) === "Step";
    });
  for (const member of children(body)) {
    const misplaced =
      (member.name === "PropertyDeclaration" && decorated(member)) ||
      (member.name === "MethodDeclaration" &&
        decorated(member) &&
        (member.getChild("static") !== null ||
          member.getChild("PrivatePropertyDefinition") !== null));
    if (misplaced) {
      report(checked, "error", "step-not-method", said("problem.stepPlace"), member);
    }
  }
}

/** A class serves all its runs: nothing is kept on `this` but what the constructor injects. */
function checkState(className: string, body: SyntaxNode, checked: Checked) {
  const { source } = checked;
  for (const method of body.getChildren("MethodDeclaration")) {
    const name = method.getChild("PropertyDefinition");
    if (name && source.of(name) === "constructor") continue;
    const block = method.getChild("Block");
    if (!block) continue;
    for (const node of findAll(block, (candidate) =>
      ["AssignmentExpression", "PostfixExpression", "UnaryExpression"].includes(candidate.name),
    )) {
      const target = node.name === "UnaryExpression" ? node.lastChild : node.firstChild;
      const path = pathOf(target, source);
      if (path?.[0] !== "this" || path.length < 2) continue;
      if (node.name === "UnaryExpression" && !/^(\+\+|--)/.test(source.of(node))) continue;
      report(
        checked,
        "error",
        "this-written",
        said("problem.thisWritten", {
          class: className,
          name: path.slice(0, 2).join("."),
        }),
        node,
      );
    }
  }
}

/** Checks a class `@Workflow` or `@WorkflowFunction`, and the `run` of a workflow. */
export function checkClass(
  className: string,
  body: SyntaxNode | null,
  run: SyntaxNode | undefined,
  context: Checked,
) {
  if (body) {
    checkPlacements(body, context);
    checkState(className, body, context);
  }
  checkSteps(className, body, context);
  if (run) checkRun(run, context);
  const code = body ?? run;
  if (code) checkAddresses(code, context);
}

/** Checks the `run` of `defineWorkflow`. */
export function checkDefinedRun(run: SyntaxNode, context: Checked) {
  checkRun(run, context);
  checkAddresses(run, context);
}
