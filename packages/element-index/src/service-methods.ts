import { callsHttp } from "./checks";
import { withoutExtension } from "./places";
import { findAll, importedBy, type Source } from "./syntax";
import type { HttpMethods } from "./types";
import { calleeOf, thisMember } from "./workflow";

/**
 * The names a file imports under another one: `{ PostOffice: "Mailer" }` for
 * `import { Mailer as PostOffice }`. The place of a class is made of the name it is declared with.
 */
export function aliasesOf(source: Source) {
  const aliases: Record<string, string> = {};
  for (const declaration of source.top.getChildren("ImportDeclaration")) {
    for (const name of importedBy(declaration)) {
      const original = name.prevSibling?.name === "as" ? name.prevSibling.prevSibling : null;
      if (original) aliases[source.of(name)] = source.of(original);
    }
  }
  return aliases;
}

/** How far a method is followed through the methods of its class that it calls. */
const FOLLOWED_DEPTH = 5;

/**
 * The methods of each class of a file that call a service over HTTP: in their own code, or through
 * another method of the same class (`relay` calls `this.send`), followed up to `FOLLOWED_DEPTH`
 * calls. A method of another class (a service that calls a service) is not followed: its file is
 * another one, and the cost of reading them all grows with the project.
 */
export function httpMethodsOf(path: string, source: Source): HttpMethods[] {
  return findAll(source.top, (node) => node.name === "ClassDeclaration").flatMap((klass) => {
    const name = klass.getChild("VariableDefinition");
    const declared = (klass.getChild("ClassBody")?.getChildren("MethodDeclaration") ?? []).flatMap(
      (method) => {
        const methodName = method.getChild("PropertyDefinition");
        const body = method.getChild("Block");
        return methodName && body ? [{ name: source.of(methodName), body }] : [];
      },
    );
    const calling = new Set(
      declared.filter(({ body }) => callsHttp(body, source)).map(({ name }) => name),
    );
    // Each round adds the methods that call one found in the rounds before: a cycle ends it.
    for (let depth = 0; depth < FOLLOWED_DEPTH; depth += 1) {
      const more = declared.filter(
        ({ name, body }) =>
          !calling.has(name) &&
          findAll(body, (node) => node.name === "CallExpression").some((call) => {
            const called = thisMember(calleeOf(call), source);
            return called !== undefined && calling.has(called);
          }),
      );
      if (more.length === 0) break;
      for (const { name } of more) calling.add(name);
    }
    const methods = declared.filter(({ name }) => calling.has(name)).map(({ name }) => name);
    return name && methods.length > 0
      ? [{ place: `${withoutExtension(path)}#${source.of(name)}`, methods }]
      : [];
  });
}
