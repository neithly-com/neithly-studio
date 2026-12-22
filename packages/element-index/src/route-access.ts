import type { SyntaxNode } from "@lezer/common";

import { syncImports } from "./edit-imports";
import { edited } from "./edit-module";
import { quoted, Refusal, refuse, type Writer } from "./edit-writer";
import { classes } from "./read-file";
import { textsOf } from "./roles";
import { dropCaller, giveCaller, USER_GUARD } from "./route-caller";
import { say } from "./say";
import { argumentsOf, children } from "./syntax";

// Who may call the route of a workflow (ADR 0041), as its controller says it, on the method that runs
// the workflow: `@ForKey()`, which the key of the API guards, or `@ForUser()`, which asks for a
// signed-in user (ADR 0069) and gives it to the workflow. Read and changed in the text of
// the controller, the one place that says it, so that the Code view and the settings agree.

export type RouteAccess = "key" | "user" | "public";

const KEY_GUARD = "#src/apps/api-key.guard";

interface Guarded {
  access: "key" | "user";
  guard: SyntaxNode;
}

const GUARDS = { key: "ForKey", user: "ForUser" } as const;

/** The method of a controller that runs `workflow`, and the decorator that guards it if one does. */
export function methodOf(writer: Writer, workflow: string) {
  const call = new RegExp(String.raw`\.run\(\s*${workflow}\b`);
  for (const declared of classes(writer.source)) {
    for (const member of children(declared.body ?? writer.source.top)) {
      if (member.name !== "MethodDeclaration") continue;
      if (!call.test(writer.source.of(member))) continue;
      const decorators = member.getChildren("Decorator");
      const guarded = (["key", "user"] as const).flatMap((access) => {
        const guard = decorators.find((decorator) =>
          new RegExp(`^@${GUARDS[access]}\\b`).test(writer.source.of(decorator)),
        );
        return guard ? [{ access, guard }] : [];
      });
      return { declared, member, decorators, ...(guarded[0] as Partial<Guarded> | undefined) };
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
    return found && (found.access ?? "public");
  });
  return access;
}

/**
 * The controller with the route that runs `workflow` guarded as asked: `@ForKey()` or `@ForUser()`
 * after its other decorators, or neither for a public one. A route that asks for a signed-in user
 * gives it to its workflow ({@link giveCaller}), and no longer does once it asks for none. The
 * text as it was when there is nothing to change.
 */
export function withRouteAccess(
  controller: { path: string; text: string },
  workflow: string,
  access: RouteAccess,
): { text: string } | { refused: string } {
  try {
    const [text] = edited(controller.path, controller.text, (writer) => {
      const found = methodOf(writer, workflow);
      const last = found?.decorators.at(-1);
      if (!found || !last) return refuse(say("access.noRoute", { workflow }));
      const { member, guard, access: now = "public" } = found;
      if (now === access) return;
      const removed: { from: number; to: number }[] = [];
      if (now === "user") removed.push(...dropCaller(writer, member, workflow));
      if (guard) removed.push(guard);
      let names: string[] = [];
      if (access === "public") {
        writer.change(writer.text.lastIndexOf("\n", guard!.from), guard!.to, "");
      } else {
        const written = `@${GUARDS[access]}()`;
        if (guard) writer.change(guard.from, guard.to, written);
        else {
          // Under the last decorator, at its own indentation.
          const lineStart = writer.text.lastIndexOf("\n", last.from) + 1;
          const indent = /^[ \t]*/.exec(writer.text.slice(lineStart, last.from))?.[0] ?? "";
          writer.change(last.to, last.to, `\n${indent}${written}`);
        }
        names = access === "user" ? giveCaller(writer, member, workflow) : ["ForKey"];
      }
      syncImports(writer, removed, names, access === "user" ? USER_GUARD : KEY_GUARD);
    });
    return { text };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}

/** The roles `@ForUser({ roles: […] })` names; none for `@ForUser()`, undefined for any other form. */
function rolesIn(writer: Writer, guard: SyntaxNode): string[] | undefined {
  const call = guard.getChild("CallExpression");
  const given = call ? argumentsOf(call) : [];
  if (given.length === 0) return [];
  const settings = writer.source.properties(given[0]);
  const roles = settings.get("roles");
  return settings.size === 1 && children(given[0]!).length === 1
    ? textsOf(writer, roles)
    : undefined;
}

/**
 * The roles the route that runs `workflow` accepts: none when any signed-in user may call it,
 * undefined when it asks for no user or says them in code.
 */
export function routeRolesOf(controller: { path: string; text: string }, workflow: string) {
  const [, roles] = edited(controller.path, controller.text, (writer) => {
    const found = methodOf(writer, workflow);
    return found?.access === "user" && found.guard ? rolesIn(writer, found.guard) : undefined;
  });
  return roles;
}

/** The controller with the route that runs `workflow` accepting `roles` only, or any without one. */
export function withRouteRoles(
  controller: { path: string; text: string },
  workflow: string,
  roles: readonly string[],
): { text: string } | { refused: string } {
  try {
    const [text] = edited(controller.path, controller.text, (writer) => {
      const found = methodOf(writer, workflow);
      if (found?.access !== "user" || !found.guard)
        return refuse(say("access.noRoute", { workflow }));
      if (!rolesIn(writer, found.guard)) return refuse(say("access.routeRolesInCode"));
      const given = roles.length === 0 ? "" : `{ roles: [${roles.map(quoted).join(", ")}] }`;
      writer.change(found.guard.from, found.guard.to, `@ForUser(${given})`);
    });
    return { text };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}
