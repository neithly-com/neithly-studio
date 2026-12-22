import type { SyntaxNode } from "@lezer/common";

import { edited } from "./edit-module";
import { quoted, Refusal, refuse, type Writer } from "./edit-writer";
import { say } from "./say";
import { children, findAll } from "./syntax";

// The roles of a project (ADR 0069), written in `ROLES`: what a route accepts and what a person has.

export const ROLES_PATH = "packages/db/src/roles.ts";

const LONGEST_ROLE = 40;

/** A role as it is kept: a role typed with a space too many is the same one. */
export const cleanRole = (typed: string) =>
  typed.trim().replace(/\s+/g, " ").slice(0, LONGEST_ROLE).trimEnd();

/** Two roles that only differ by their capitals would be taken for one another. */
export const sameRole = (one: string, other: string) =>
  one.toLocaleLowerCase() === other.toLocaleLowerCase();

/** The strings of a list, or undefined when it holds anything else. */
export function textsOf(writer: Writer, list: SyntaxNode | undefined) {
  if (list?.name !== "ArrayExpression") return undefined;
  const texts = children(list).map((item) => writer.source.string(item));
  return texts.some((text) => text === undefined) ? undefined : (texts as string[]);
}

/** The list `ROLES` is given, under its `as const satisfies …`. */
const listIn = (writer: Writer) => {
  const declared = findAll(
    writer.source.top,
    (node) =>
      node.name === "VariableDeclaration" &&
      writer.source.of(node.getChild("VariableDefinition") ?? node) === "ROLES",
  )[0];
  return declared && findAll(declared, (node) => node.name === "ArrayExpression")[0];
};

/** The roles of the project, from the text of its file; undefined when it lists them otherwise. */
export const rolesOf = (text: string) =>
  edited(ROLES_PATH, text, (writer) => textsOf(writer, listIn(writer)))[1];

/** The file of the roles with those of `names` it lacks after the others. */
export function withRoles(
  text: string,
  names: readonly string[],
): { text: string } | { refused: string } {
  try {
    const [next] = edited(ROLES_PATH, text, (writer) => {
      const list = listIn(writer);
      const known = textsOf(writer, list);
      if (!list || !known) return refuse(say("access.rolesInCode"));
      const added = names.filter((name) => !known.includes(name));
      if (added.length === 0) return;
      writer.change(list.from, list.to, `[${[...known, ...added].map(quoted).join(", ")}]`);
    });
    return { text: next };
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    throw error;
  }
}
