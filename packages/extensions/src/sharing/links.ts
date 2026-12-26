import { posix } from "node:path";

import { ID } from "./imports";

/** What the tool writes in the package of an extension that has optional ones: which are there. */
export const LINKS_FILE = "extension-links.ts";

/**
 * A file as an install writes it: each shared import from the package of the extension in the
 * project, and `optional` given the links the tool keeps, which say what is there.
 */
export function withSharedImports(path: string, text: string) {
  const linked = text.replace(
    new RegExp(String.raw`(\bfrom\s*|\bimport\s*\(?\s*)(["'])#extensions\/(${ID})\2`, "g"),
    (_, before: string, quote: string, id: string) =>
      `${before}${quote}@repo/${id.replace("/", "--")}/public${quote}`,
  );
  const call = new RegExp(
    String.raw`(?<![.\w$])(optional\s*\(\s*)(["'])(#extensions\/${ID})\2\s*,?\s*\)`,
    "g",
  );
  if (!call.test(linked)) return linked;
  const to = posix.relative(posix.dirname(path), LINKS_FILE).replace(/\.ts$/, "");
  const from = to.startsWith(".") ? to : `./${to}`;
  // At the end, where no line of the author moves: an import is read before the code all the same.
  return `${linked.replace(call, "$1$2$3$2, extensionLinks)").trimEnd()}\n\nimport { extensionLinks } from "${from}";\n`;
}

export type ExtensionLink = {
  id: string;
  installed: boolean;
  /** What the code takes from it: a function when it calls it. */
  names: readonly { name: string; called: boolean }[];
};

/**
 * What stands for one that is not there: the code that does without it has the same types to pass
 * the checks of the project with, a name being a function when the code calls it.
 */
function absent({ names }: ExtensionLink) {
  const members = names.map(({ name, called }) => `${name}: ${called ? "AbsentFunction" : "any"}`);
  return `undefined as\n    | {\n${[...members, "[name: string]: any"].map((each) => `        ${each};\n`).join("")}      }\n    | undefined`;
}

/** The links of an extension, `null` when it has no optional one. */
export function linksText(links: readonly ExtensionLink[]) {
  if (links.length === 0) return null;
  const sorted = links.toSorted((a, b) => (a.id < b.id ? -1 : 1));
  const present = sorted.filter((each) => each.installed);
  const keyOf = (id: string) => id.replace("/", "--");
  const nameOf = (id: string) => `extension${sorted.findIndex((each) => each.id === id) + 1}`;
  return [
    "// Written by the tool (ADR 0107): the extensions this one adapts to, and which are installed.",
    ...(present.length < sorted.length ? ["/* oxlint-disable typescript/no-explicit-any */"] : []),
    ...(sorted.some((each) => !each.installed && each.names.some(({ called }) => called))
      ? ['import type { AbsentFunction } from "@repo/extension-sdk";']
      : []),
    ...present.map(({ id }) => `import * as ${nameOf(id)} from "@repo/${keyOf(id)}/public";`),
    "",
    "export const extensionLinks = {",
    ...sorted.map((link) => {
      const name = nameOf(link.id);
      const value = link.installed ? `${name} as typeof ${name} | undefined` : absent(link);
      return `  "#extensions/${link.id}": ${value},`;
    }),
    "};",
    "",
  ].join("\n");
}
