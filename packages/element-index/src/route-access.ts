import type { SyntaxNode } from "@lezer/common";

import { syncImports } from "./edit-imports";
import { edited } from "./edit-module";
import { Refusal, refuse, type Writer } from "./edit-writer";
import { classes } from "./read-file";
import { say } from "./say";
import { children } from "./syntax";

// Who may call the route of a workflow (ADR 0041), as its controller says it: `@ForKey()` on the
// method that runs the workflow, which the key of the API guards. Read and changed in the text of
// the controller, the one place that says it, so that the Code view and the settings agree.

export type RouteAccess = "key" | "public";

const KEY_GUARD = "#src/apps/api-key.guard";

/** The method of a controller that runs `workflow`, with its `@ForKey()` if it has one. */
function methodOf(writer: Writer, workflow: string) {
  const call = new RegExp(String.raw`\.run\(\s*${workflow}\b`);
  for (const declared of classes(writer.source)) {
    for (const member of children(declared.body ?? writer.source.top)) {
      if (member.name !== "MethodDeclaration") continue;
      if (!call.test(writer.source.of(member))) continue;
      const decorators = member.getChildren("Decorator");
      const key = decorators.find((decorator) => /^@ForKey\b/.test(writer.source.of(decorator)));
      return { decorators, key } satisfies {
        decorators: SyntaxNode[];
        key: SyntaxNode | undefined;
      };
    }
  }
  return undefined;
}

/**
 * Who may call the route that runs `workflow` (its class name), read in the text of its
 * controller; undefined when no method of it runs that workflow.
 */
export function routeAccessOf(
  controller: { path: string; text: string },
  workflow: string,
): RouteAccess | undefined {
  const [, access] = edited(controller.path, controller.text, (writer) => {
    const found = methodOf(writer, workflow);
    return found === undefined ? undefined : found.key ? "key" : "public";
  });
  return access;
}

/**
 * The controller with the route that runs `workflow` protected by the key (`@ForKey()` after its
 * other decorators, and its import) or public (the decorator and its import gone, if nothing else
 * reads it). The text as it was when there is nothing to change.
 */
export function withRouteAccess(
  controller: { path: string; text: string },
  workflow: string,
  access: RouteAccess,
): { text: string } | { refused: string } {
  try {
    const [text] = edited(controller.path, controller.text, (writer) => {
      const found = methodOf(writer, workflow);
      if (!found) return refuse(say("access.noRoute", { workflow }));
      if (access === "key" && !found.key) {
        const last = found.decorators.at(-1);
        if (!last) return refuse(say("access.noRoute", { workflow }));
        // Under the last decorator, at its own indentation.
        const lineStart = writer.text.lastIndexOf("\n", last.from) + 1;
        const indent = /^[ \t]*/.exec(writer.text.slice(lineStart, last.from))?.[0] ?? "";
        writer.change(last.to, last.to, `\n${indent}@ForKey()`);
        syncImports(writer, [], ["ForKey"], KEY_GUARD);
      } else if (access === "public" && found.key) {
        const from = writer.text.lastIndexOf("\n", found.key.from);
        writer.change(from, found.key.to, "");
        syncImports(writer, [found.key], [], KEY_GUARD);
      }
      return undefined;
    });
    return { text };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}
