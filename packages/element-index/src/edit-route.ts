import type { SyntaxNode } from "@lezer/common";

import { handlerOf, type WrittenFile } from "./create-workflow";
import { dropImports, ensureValue, syncImports } from "./edit-imports";
import { edited } from "./edit-module";
import { declaredRoute, setRoute } from "./edit-route-setting";
import type { WorkflowRoute } from "./edit-route-setting";
import { quoted, Refusal, refuse, type Writer } from "./edit-writer";
import { methodOf } from "./route-access";
import { callerIn } from "./route-caller";
import { type NewRouteMethod, pathParametersOf } from "./route-path";
import { say } from "./say";
import { children, findAll, readsName } from "./syntax";

// The route of an HTTP workflow, changed from its settings. It is said twice in a generated app:
// by `route` in the workflow, for the admin API, and by the method of the controller that serves
// it. Both change together. Only a method written as the tool writes it is rewritten: what was
// changed by hand stays, and the change is made in the Code view.

interface File {
  path: string;
  text: string;
}

const NEST = "@nestjs/common";
const ROUTE = /^@(Get|Post|Put|Patch|Delete)\(\s*(?:"([^"]*)"|'([^']*)')?\s*\)$/;

const decoratorOf = (method: NewRouteMethod) => method[0] + method.slice(1).toLowerCase();

/** The decorators of `@nestjs/common` the handler of a route reads. */
const nestNames = ({ method, path }: WorkflowRoute) => [
  decoratorOf(method),
  method === "GET" || method === "DELETE" ? "Query" : "Body",
  ...(pathParametersOf(path).length > 0 ? ["Param"] : []),
];

const bare = (path: string) => path.replace(/^\/+|\/+$/g, "");

/** A path as the router matches it: a parameter whatever its name. */
const matched = (path: string) => bare(path).replaceAll(/:\w+/g, ":");

/** A method as written, its layout aside: what the formatter may change does not count. */
const compact = (code: string) => code.replaceAll(/\s+/g, "").replaceAll(",)", ")");

/**
 * The method of the controller that serves `old` for `className`, refused unless it is as the tool
 * writes it: what was changed by hand is changed in the Code view.
 */
export function servingMethod(
  writer: Writer,
  className: string,
  input: string,
  old: WorkflowRoute,
) {
  const found = methodOf(writer, className) ?? refuse(say("route.gone", { workflow: className }));
  const { declared, member, decorators } = found;
  const { source } = writer;
  const serving = decorators.filter((decorator) => ROUTE.test(source.of(decorator)));
  const [decorator] = serving;
  if (serving.length !== 1 || !decorator) refuse(say("route.byHand"));
  const [, verb, double, single] = ROUTE.exec(source.of(decorator))!;
  if (verb !== decoratorOf(old.method) || bare(double ?? single ?? "") !== bare(old.path)) {
    refuse(say("route.differs"));
  }

  // The method itself, after its decorators: the whole of it must be what the tool writes.
  const last = decorators.at(-1)!;
  let start: SyntaxNode | null = last.nextSibling;
  while (start?.name.endsWith("Comment")) start = start.nextSibling;
  const name = member.getChild("PropertyDefinition");
  if (!start || !name) refuse(say("route.byHand"));
  const code = writer.text.slice(start.from, member.to);
  const field = /\breturn\s+this\.(\w+)\.run\(/.exec(code)?.[1];
  if (field === undefined) refuse(say("route.byHand"));
  const caller = callerIn(writer, member);
  const shape = {
    handler: source.of(name),
    className,
    input,
    field,
    ...(caller && { caller: source.of(caller.binding) }),
  };
  const unit = writer.unit;
  if (compact(code) !== compact(handlerOf({ ...shape, ...old }, unit).join("\n"))) {
    refuse(say("route.byHand"));
  }
  return { declared, member, decorator, start, shape };
}

/** The controller with the method that runs the workflow serving `route` instead of `old`. */
function rewriteController(
  writer: Writer,
  className: string,
  input: string,
  old: WorkflowRoute,
  route: WorkflowRoute,
) {
  const { declared, member, decorator, start, shape } = servingMethod(
    writer,
    className,
    input,
    old,
  );
  const { source, unit } = writer;

  // No other method of the controller may answer the same request.
  for (const other of children(declared.body ?? source.top)) {
    if (other.name !== "MethodDeclaration" || other.from === member.from) continue;
    for (const one of other.getChildren("Decorator")) {
      const [, otherVerb, a, b] = ROUTE.exec(source.of(one)) ?? [];
      if (
        otherVerb === decoratorOf(route.method) &&
        matched(a ?? b ?? "") === matched(route.path)
      ) {
        refuse(say("route.taken", { method: route.method, path: route.path }));
      }
    }
  }

  const lineStart = writer.text.lastIndexOf("\n", start.from) + 1;
  const indent = /^[ \t]*/.exec(writer.text.slice(lineStart, start.from))![0];
  writer.change(start.from, member.to, handlerOf({ ...shape, ...route }, unit).join(`\n${indent}`));
  writer.change(
    decorator.from,
    decorator.to,
    `@${decoratorOf(route.method)}(${quoted(route.path)})`,
  );
}

/**
 * The workflow and its controller with the route that runs `className` changed to `route`; no
 * file when it is the one already said. The texts are not formatted: the API formats what it saves.
 */
export function editRoute(
  workflow: File,
  controller: File,
  className: string,
  route: WorkflowRoute,
): { files: WrittenFile[] } | { refused: string } {
  try {
    let read: ReturnType<typeof declaredRoute> | undefined;
    const [workflowText] = edited(workflow.path, workflow.text, (writer) => {
      const index = writer.workflows.findIndex((one) => one.indexed.declaredAs === className);
      read = declaredRoute(writer, index);
      setRoute(writer, index, route);
    });
    const { input, old } = read!;
    if (old.method === route.method && old.path === route.path) return { files: [] };

    const at = controller.path;
    let [text] = edited(at, controller.text, (writer) =>
      rewriteController(writer, className, input, old, route),
    );
    [text] = edited(at, text, (writer) => syncImports(writer, [], nestNames(route), NEST));
    [text] = edited(at, text, (writer) => {
      if (pathParametersOf(route.path).length > 0) ensureValue(writer, "z", "zod");
    });
    [text] = edited(at, text, (writer) => {
      const needed = new Set(nestNames(route));
      const gone = nestNames(old).filter(
        (name) =>
          !needed.has(name) &&
          findAll(writer.source.top, (node) => readsName(node) && writer.source.of(node) === name)
            .length === 0,
      );
      dropImports(writer, new Set(gone));
    });
    return {
      files: [
        { path: workflow.path, text: workflowText, added: false },
        { path: at, text, added: false },
      ],
    };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}
