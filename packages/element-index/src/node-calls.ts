import type { SyntaxNode } from "@lezer/common";

import { applyChanges } from "./edit";
import { syncImports } from "./edit-imports";
import { Refusal, Writer } from "./edit-writer";
import { indexProject } from "./project";
import { EXTENSIONS_FILE, importsOf, kindOfPath, readFile } from "./read-file";
import { argumentsOf, findAll, importedBy, sourceOf } from "./syntax";
import type { IndexedNode } from "./types";
import { EXTENSIONS_MODULE, nodeCallOf } from "./workflow";

// The calls `runExtensionNode("…", "…", { … })` written before the nodes were functions, turned
// into `BasicAuth.hashPassword({ … })` when the tool writes those functions (ADR 0068).

/**
 * The workflows and the functions among `files` with their calls of nodes turned into the typed
 * ones, those that change only. `files` holds also what says how each application calls each node:
 * its `src/extensions.ts`, and the `*.node.ts` of the extensions.
 */
export function withTypedNodeCalls(files: readonly { path: string; text: string }[]) {
  const nodes = indexProject([...files]).elements.filter((element) => element.kind === "node");
  return files.flatMap(({ path, text }) => {
    const kind = kindOfPath(path);
    const app = /^apps\/([^/]+)\//.exec(path)?.[1];
    if (app === undefined || (kind !== "workflow" && kind !== "function")) return [];
    const typed = typedCallsIn(path, text, app, nodes);
    return typed === text ? [] : [{ path, text: typed }];
  });
}

/** A call of a node of an extension in the code of an application, and the method it is in. */
export interface ExtensionCall {
  path: string;
  /** As written: `BasicAuth.hashPassword`, or `runExtensionNode`. */
  call: string;
  method?: string;
}

/**
 * The calls of the nodes of the extension `slug` in `files`, each place once: what a removal
 * leaves broken. `files` holds also the `src/extensions.ts` of each application, which names the
 * object of each extension.
 */
export function extensionCalls(
  files: readonly { path: string; text: string }[],
  slug: string,
): ExtensionCall[] {
  const functions = files.flatMap(({ path, text }) => readFile(path, text).nodeFunctions ?? []);
  const found = files.flatMap(({ path, text }) => {
    const app = /^apps\/([^/]+)\//.exec(path)?.[1];
    if (app === undefined || EXTENSIONS_FILE.test(path)) return [];
    const objects = new Set(
      functions
        .filter((each) => each.app === app && each.extension === slug)
        .map(({ object }) => object),
    );
    const source = sourceOf(text);
    const imports = importsOf(source);
    return findAll(source.top, (node) => node.name === "CallExpression").flatMap(
      (node): ExtensionCall[] => {
        const call = nodeCallOf(node, source, imports);
        const theirs = call?.calls ? objects.has(call.calls.object) : call?.extension === slug;
        if (!call || !theirs) return [];
        let method = node.parent;
        while (method && method.name !== "MethodDeclaration") method = method.parent;
        const name = method?.getChild("PropertyDefinition");
        return [
          {
            path,
            call: call.calls ? `${call.calls.object}.${call.calls.function}` : "runExtensionNode",
            ...(name ? { method: source.of(name) } : {}),
          },
        ];
      },
    );
  });
  const places = new Map(found.map((each) => [`${each.path} ${each.method} ${each.call}`, each]));
  return [...places.values()];
}

function typedCallsIn(path: string, text: string, app: string, nodes: readonly IndexedNode[]) {
  const writer = new Writer(path, text);
  const { source } = writer;
  const imports = importsOf(source);
  const declarations = source.top.getChildren("ImportDeclaration");
  const imported = new Set(declarations.flatMap(importedBy).map((name) => name.from));
  // A name the code gives to something of its own would hide the import.
  const own = new Set(
    findAll(
      source.top,
      (node) => node.name === "VariableDefinition" && !imported.has(node.from),
    ).map((node) => source.of(node)),
  );
  const replaced: { from: number; to: number }[] = [];
  const objects = new Set<string>();
  for (const call of findAll(source.top, (node) => node.name === "CallExpression")) {
    const input = argumentsOf(call)[2];
    const named = typedName(call);
    if (!input || !named) continue;
    // A comment among the names would be lost with them.
    if (/\/[/*]/.test(text.slice(call.from, input.from))) continue;
    writer.change(call.from, input.from, `${named.object}.${named.function}(`);
    replaced.push({ from: call.from, to: input.from });
    objects.add(named.object);
  }
  if (objects.size === 0) return text;
  try {
    syncImports(writer, replaced, [...objects].toSorted(), EXTENSIONS_MODULE);
  } catch (error) {
    // The file has something else of that name: its calls stay as they are, which run all the same.
    if (error instanceof Refusal) return text;
    throw error;
  }
  return applyChanges(text, writer.changes);

  /** The function to call instead, when what the call gives is what the function takes. */
  function typedName(call: SyntaxNode) {
    const read = nodeCallOf(call, source, imports);
    if (!read || read.calls || !read.input || !("fields" in read.input)) return undefined;
    const node = nodes.find((one) => one.extension === read.extension && one.slug === read.node);
    const named = node?.calledAs?.find((each) => each.app === app);
    if (!node?.schema || !named || own.has(named.object)) return undefined;
    const from = imports[named.object];
    if (from !== undefined && from !== EXTENSIONS_MODULE) return undefined;
    const given = new Set(read.input.fields.map((field) => field.name));
    const taken = node.schema.fields.filter((field) => field.parent === undefined);
    const whole = taken.every((field) => field.optional || given.has(field.name));
    const known = [...given].every((name) => taken.some((field) => field.name === name));
    return whole && known ? named : undefined;
  }
}
