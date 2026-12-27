import { withoutComments } from "../code-text";
import { type Declaration, declarationsOf } from "./declarations";
import { filesOf, PUBLIC_FILE } from "./imports";

/** Where the relative import `specifier` of `path` leads, among the files of the extension. */
function resolved(
  files: Readonly<Record<string, string>>,
  path: string,
  specifier: string,
): string | undefined {
  return filesOf(path, specifier).find((each) => files[each] !== undefined);
}

/**
 * What an extension shares, by name: each with what whoever calls it sees, the types it is written
 * with included, so that two versions compare. Undefined when it has no `public.ts`.
 */
export function sharedBy(
  files: Readonly<Record<string, string>>,
): ReadonlyMap<string, string> | undefined {
  if (files[PUBLIC_FILE] === undefined) return undefined;
  const cache = new Map<string, Declaration[]>();
  const codeOf = (path: string) => withoutComments(files[path] ?? "");
  const declared = (path: string) => {
    const known = cache.get(path) ?? declarationsOf(files[path] ?? "");
    cache.set(path, known);
    return known;
  };

  /** Where `name` of `path` is declared: there, or in the file it is imported from. */
  const find = (
    path: string,
    name: string,
    seen = new Set<string>(),
  ): { path: string; declaration: Declaration } | string | undefined => {
    if (seen.has(`${path} ${name}`)) return undefined;
    seen.add(`${path} ${name}`);
    const own = declared(path).find((each) => each.name === name);
    if (own) return { path, declaration: own };
    const code = codeOf(path);
    for (const [, clause = "", , specifier = ""] of code.matchAll(
      /(?<![.\w$])(?:import|export)\s+(?:type\s+(?=[{*\w]))?([\w$*\s{},]*?)\s*from\s*(["'])([^"']+)\2/g,
    )) {
      const source = given(clause, name);
      if (source === undefined && !/^\s*\*\s*$/.test(clause)) continue;
      const target = specifier.startsWith(".") ? resolved(files, path, specifier) : undefined;
      if (target === undefined) {
        if (source !== undefined) return `${source} from ${specifier}`;
        continue;
      }
      const there = source === "*" ? undefined : find(target, source ?? name, seen);
      if (there) return there;
      if (source !== undefined) return `${source} from ${specifier}`;
    }
    return undefined;
  };

  const signatureOf = (path: string, name: string) => {
    const seen = new Set<string>();
    const said = (from: string, wanted: string, isRoot: boolean): string[] => {
      const place = find(from, wanted);
      if (place === undefined) return [];
      if (typeof place === "string") return isRoot ? [place] : [];
      const { declaration } = place;
      const at = `${place.path} ${declaration.name}`;
      if (seen.has(at) || (!isRoot && !declaration.type)) return [];
      seen.add(at);
      const words = new Set(declaration.signature.match(/[A-Za-z_$][\w$]*/g));
      return [
        declaration.signature,
        ...[...words].flatMap((word) => said(place.path, word, false)),
      ];
    };
    return said(path, name, true).join("\n");
  };

  const shared = new Map<string, string>();
  const collect = (path: string, seen: Set<string>, isRoot: boolean) => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const { name, exported } of declared(path)) {
      if (exported && (isRoot || name !== "default") && !shared.has(name)) {
        shared.set(name, signatureOf(path, name));
      }
    }
    const code = codeOf(path);
    for (const [, list = "", , specifier] of code.matchAll(
      /(?<![.\w$])export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*(["'])([^"']+)\2)?/g,
    )) {
      for (const each of list.split(",")) {
        const [, name, as] = /^\s*(?:type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?/.exec(each) ?? [];
        if (name === undefined || shared.has(as ?? name)) continue;
        const target = specifier?.startsWith(".")
          ? resolved(files, path, specifier)
          : specifier === undefined
            ? path
            : undefined;
        shared.set(as ?? name, target ? signatureOf(target, name) : `${name} from ${specifier}`);
      }
    }
    for (const [, as, , specifier = ""] of code.matchAll(
      /(?<![.\w$])export\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*(["'])([^"']+)\2/g,
    )) {
      const target = specifier.startsWith(".") ? resolved(files, path, specifier) : undefined;
      if (as !== undefined) shared.set(as, `* from ${specifier}`);
      else if (target) collect(target, seen, false);
    }
  };
  collect(PUBLIC_FILE, new Set(), true);
  return shared;
}

/** What `name` is called where a clause takes it from: `{ send as sendMail }` takes `send`. */
function given(clause: string, name: string): string | undefined {
  for (const each of /\{([^}]*)\}/.exec(clause)?.[1]?.split(",") ?? []) {
    const [, source, as] = /^\s*(?:type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?/.exec(each) ?? [];
    if ((as ?? source) === name) return source;
  }
  if (/\*\s*as\s+([\w$]+)/.exec(clause)?.[1] === name) return "*";
  return /^\s*([\w$]+)\s*(?:,|$)/.exec(clause)?.[1] === name ? "default" : undefined;
}
