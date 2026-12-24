// An import added to a file the tool wrote, such as the one of a new workflow in app.module.ts,
// stands on the lines where a piece adds its own: git calls that a conflict, though the order of
// two imports says nothing. Set aside before the merge, and put back after it.

/** An `import` statement, over several lines or not, and the module it names. */
const IMPORT = /^import\s[^;]*?["']([^"']+)["'];\n/gm;

/** One that only runs its module: the formatter keeps it in place, since the order counts. */
const SIDE_EFFECT = /^import\s*["']/;

/**
 * `current` without its imports of modules the tool's two versions of the file do not import,
 * and those statements.
 */
export function withoutAddedImports(current: string, before: string, after: string) {
  const known = new Set(
    [...before.matchAll(IMPORT), ...after.matchAll(IMPORT)].map((found) => found[1]),
  );
  const added: string[] = [];
  const rest = current.replace(IMPORT, (statement: string, module: string) => {
    if (known.has(module) || SIDE_EFFECT.test(statement)) return statement;
    added.push(statement);
    return "";
  });
  return { rest, added };
}

/** `text` with `added` after its last import: the formatter then puts them in their order. */
export function withImports(text: string, added: readonly string[]) {
  const last = [...text.matchAll(IMPORT)].at(-1);
  const at = last ? last.index + last[0].length : 0;
  return `${text.slice(0, at)}${added.join("")}${text.slice(at)}`;
}
