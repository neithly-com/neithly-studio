import type { SyntaxNode } from "@lezer/common";

import {
  addRoute,
  checkNewWorkflow,
  type ControllerPlace,
  namesOf,
  type NewTrigger,
  type NewWorkflow,
  type WrittenFile,
} from "./create-workflow";
import { dropUnusedImports, ensureValue, syncImports } from "./edit-imports";
import { aliasOf, edited } from "./edit-module";
import { setProperty } from "./edit-options";
import { servingMethod } from "./edit-route";
import { declaredRoute } from "./edit-route-setting";
import { linesOf, quoted, Refusal, refuse, removeLines, Writer } from "./edit-writer";
import { settingOf, startingEvent } from "./read-file";
import { methodOf } from "./route-access";
import { takeCaller } from "./route-caller";
import { say } from "./say";
import { children, findAll, readsName, within } from "./syntax";

// What starts a workflow, changed from its settings (ADR 0077): a request, an event or the clock.
// A request is served by a method of the controller of its module, and takes its input from the
// request; an event gives its payload as input; the clock gives nothing. So a change of start
// writes the trigger and the input of the workflow, and adds or takes off its route.

interface File {
  path: string;
  text: string;
}

export interface StartChange {
  workflow: File;
  /** The class of the workflow among those of its file. */
  className: string;
  trigger: NewTrigger;
  /** The module that provides it, and the controller of that module (see `controllerOf`). */
  module: File;
  controller: (ControllerPlace & { text: string | undefined }) | undefined;
  documented?: boolean;
  keyed?: boolean;
  /** Whether the engine starts workflows on a schedule (see `servesSchedules`). */
  scheduled?: boolean;
}

/** The workflow of `className`, with what its settings say of its start. */
function startOf(writer: Writer, className: string) {
  const at = writer.workflows.findIndex((one) => one.indexed.declaredAs === className);
  const workflow = writer.workflows[at];
  const object = workflow?.object;
  if (!workflow || object?.name !== "ObjectExpression" || workflow.indexed.form === "define") {
    return refuse(say("workflow.settingsInCode"));
  }
  const trigger = settingOf(writer.source, object, "trigger");
  const input = settingOf(writer.source, object, "input");
  const slug = workflow.indexed.slug;
  if (trigger?.name !== "ObjectExpression" || !input || slug === undefined) {
    return refuse(say("start.inCode"));
  }
  return { at, workflow, object, trigger, input, slug };
}

/** The declaration `const <name> = …` of the file, exported or not. */
function declarationOf(writer: Writer, name: string) {
  const { source } = writer;
  for (const statement of children(source.top)) {
    const declaration =
      statement.name === "ExportDeclaration"
        ? statement.getChild("VariableDeclaration")
        : statement.name === "VariableDeclaration"
          ? statement
          : null;
    const variable = declaration?.getChild("VariableDefinition");
    if (!declaration || !variable || source.of(variable) !== name) continue;
    const equals = declaration.getChild("Equals");
    const value = equals?.nextSibling;
    if (value) return { statement, declaration, value, exported: statement !== declaration };
  }
  return undefined;
}

/** The `type Input = z.output<typeof …>` of the file built on `schema`, written over `next`. */
function retype(writer: Writer, schema: string, next: string) {
  const { source } = writer;
  const wanted = `typeof ${schema}`;
  const retyped: SyntaxNode[] = [];
  for (const node of findAll(source.top, (one) => one.name === "TypeofType")) {
    if (source.of(node).replaceAll(/\s+/g, " ") === wanted) {
      writer.change(node.from, node.to, `typeof ${next}`);
      retyped.push(node);
    }
  }
  return retyped;
}

/** Whether `name` is read anywhere but inside `ranges` and the types built on it. */
function readElsewhere(writer: Writer, name: string, ranges: readonly SyntaxNode[]) {
  const { source } = writer;
  const types = findAll(source.top, (one) => one.name === "TypeofType");
  return (
    findAll(
      source.top,
      (node) => readsName(node) && source.of(node) === name && !within(node, [...ranges, ...types]),
    ).length > 0
  );
}

function cronTrigger({ schedule, timezone }: Extract<NewTrigger, { type: "cron" }>) {
  return `{ type: "cron", schedule: ${quoted(schedule.trim())}, timezone: ${quoted(timezone)} }`;
}

/** The workflow with its input and its trigger rewritten for `change.trigger`. */
export function rewriteStart(writer: Writer, className: string, to: NewTrigger) {
  const { source } = writer;
  const { workflow, object, trigger, input, slug } = startOf(writer, className);
  // A new schedule: nothing else changes.
  if (to.type === "cron" && workflow.indexed.trigger.type === "cron") {
    writer.change(trigger.from, trigger.to, cronTrigger(to));
    return { slug, input: undefined };
  }
  const fromEvent = workflow.indexed.trigger.type === "event";
  const event = fromEvent ? startingEvent(source, object) : undefined;
  if (fromEvent && (event?.input === undefined || workflow.indexed.inputOf !== "event")) {
    refuse(say("workflow.inputNotEvent"));
  }
  const names = namesOf(slug);
  let written: string;
  if (to.type === "cron") {
    written = cronTrigger(to);
  } else if (to.type === "http") {
    written = `{ type: "http" }`;
  } else {
    written = `{ type: "event", event: ${to.event.variable}.name }`;
  }
  writer.change(trigger.from, trigger.to, written);

  const local = input.name === "VariableName" ? source.of(input) : undefined;
  const declared = local === undefined ? undefined : declarationOf(writer, local);
  if (!fromEvent && !declared) refuse(say("start.inputElsewhere"));

  if (to.type === "event") {
    const { variable, path } = to.event;
    writer.change(input.from, input.to, `${variable}.schema`);
    retype(writer, fromEvent ? source.of(input) : `${local}`, `${variable}.schema`);
    if (declared) {
      if (readElsewhere(writer, local!, [input, declared.statement])) {
        refuse(say("start.inputRead", { name: local! }));
      }
      const lines = linesOf(writer, declared.statement);
      if (lines) removeLines(writer, lines.from, lines.to);
    }
    syncImports(writer, [], [variable], aliasOf(path)!);
  } else if (fromEvent) {
    // A schema of its own, empty, in place of the event's: a route's fields are added to it.
    let statement: SyntaxNode = object;
    while (statement.parent && statement.parent !== source.top) statement = statement.parent;
    const prefix = to.type === "http" ? "export " : "";
    // Above the type built on it, when the file declares one.
    const alias = source.top
      .getChildren("TypeAliasDeclaration")
      .find((one) => source.of(one).includes(`typeof ${source.of(input)}`));
    const before = alias?.from ?? statement.from;
    writer.change(before, before, `${prefix}const ${names.input} = z.object({});\n\n`);
    writer.change(input.from, input.to, names.input);
    const retyped = retype(writer, source.of(input), names.input);
    // The event is no longer read: its import goes with it.
    dropUnusedImports(writer, [trigger, input, ...retyped]);
    ensureValue(writer, "z", "zod");
  } else {
    writer.change(declared!.value.from, declared!.value.to, "z.object({})");
    if (to.type === "http" && !declared!.exported) {
      writer.change(declared!.statement.from, declared!.statement.from, "export ");
    }
  }

  // Only a route has a signed-in user to give: the workflow no longer takes one.
  if (to.type !== "http") takeCaller(writer, className, false);

  // A turn by a field of the input would name a field it no longer has.
  if (settingOf(source, object, "oneAtATime")?.name === "String") {
    setProperty(writer, object, "oneAtATime", undefined, () => {});
  }
  if (to.type === "http") {
    setProperty(
      writer,
      object,
      "route",
      `{ method: ${quoted(to.method)}, path: ${quoted(to.path)} }`,
      () => {},
    );
  } else {
    setProperty(writer, object, "route", undefined, () => {});
  }
  return { slug, input: local };
}

/** The controller without the method that served the route, nor what only it read. */
function removeRoute(
  controller: File,
  className: string,
  input: string,
  old: { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string },
) {
  let [text] = edited(controller.path, controller.text, (writer) => {
    const { member } = servingMethod(writer, className, input, old);
    const lines = linesOf(writer, member) ?? refuse(say("route.byHand"));
    removeLines(writer, lines.from, lines.to);
    dropUnusedImports(writer, [member]);
  });
  // `Workflows`, once no method left runs anything.
  [text] = edited(controller.path, text, (writer) => {
    const { source } = writer;
    if (/\bthis\.workflows\b/.test(writer.text)) return;
    const constructors = findAll(
      source.top,
      (node) =>
        node.name === "MethodDeclaration" &&
        source.of(node).startsWith("constructor(") &&
        /^constructor\(\s*@Inject\(Workflows\) private readonly workflows: Workflows,?\s*\)\s*\{\s*\}$/.test(
          source.of(node),
        ),
    );
    for (const constructor of constructors) {
      const lines = linesOf(writer, constructor);
      if (lines) {
        removeLines(writer, lines.from, lines.to);
        dropUnusedImports(writer, [constructor]);
      }
    }
  });
  return text;
}

/**
 * The files with the workflow started by `change.trigger`: its trigger and its input rewritten,
 * its route added to or taken off the controller of its module. Refused when what it replaces is
 * not written as the tool writes it. The texts are not formatted: the API formats what it saves.
 */
export function changeStart(change: StartChange): { files: WrittenFile[] } | { refused: string } {
  const { workflow, className, trigger: to, module } = change;
  try {
    if (to.type === "cron" && !change.scheduled) refuse(say("create.noSchedules"));
    const read = new Writer(workflow.path, workflow.text);
    const { at, workflow: found, slug } = startOf(read, className);
    const from = found.indexed.trigger;
    const asNew: NewWorkflow = {
      folder: workflow.path.slice(0, workflow.path.lastIndexOf("/")),
      slug,
      name: found.indexed.name ?? slug,
      trigger: to,
    };
    const refusal = checkNewWorkflow(asNew);
    if (refusal) refuse(refusal);
    const rescheduled = from.type === "cron" && to.type === "cron";
    if (from.type === to.type && !rescheduled) refuse(say("start.same"));
    const old = from.type === "http" ? declaredRoute(read, at) : undefined;

    const [text, written] = edited(workflow.path, workflow.text, (writer) =>
      rewriteStart(writer, className, to),
    );
    const files: WrittenFile[] = [{ path: workflow.path, text, added: false }];

    const controller = change.controller;
    if (old) {
      if (controller?.text === undefined) refuse(say("route.gone", { workflow: className }));
      const without = removeRoute(
        { path: controller.path, text: controller.text },
        className,
        old.input,
        old.old,
      );
      files.push({ path: controller.path, text: without, added: false });
    }
    if (to.type === "http") {
      // The route is written on the names a new workflow takes: its class and its input.
      const names = namesOf(slug);
      const input = written.input ?? names.input;
      if (names.className !== className || (from.type !== "event" && input !== names.input)) {
        refuse(say("start.otherNames", { className: names.className, input: names.input }));
      }
      if (controller?.text !== undefined) {
        const taken = new Writer(controller.path, controller.text);
        if (methodOf(taken, className)) refuse(say("route.differs"));
      }
      const served = addRoute(asNew, module, controller, {
        documented: change.documented ?? false,
        keyed: change.keyed ?? false,
      });
      if ("refused" in served) return served;
      if (served.moduleText !== module.text) {
        files.push({ path: module.path, text: served.moduleText, added: false });
      }
      files.push(served.controller);
    }
    return { files };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}
