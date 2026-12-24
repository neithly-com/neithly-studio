import type { ValueImport } from "@repo/element-index";

// The names a person picked in the list of an expression field that the file does not import yet
// (#1563). The pick is made in the field, and the write goes through the writer with the edit of
// its part: the names wait here between the two, and each goes with the value that reads it. The
// writer imports a name only when the value reads it, so one picked then typed away costs nothing.

const picked = new Map<string, string>();

export function pickImport({ name, module }: ValueImport) {
  picked.set(name, module);
}

export function forgetPickedImports() {
  picked.clear();
}

/** The edit with the picked imports on each expression it writes: all of its values, nested. */
export function withPickedImports<T>(edit: T): T {
  if (picked.size === 0) return edit;
  const imports = [...picked].map(([name, module]) => ({ name, module }));
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (typeof value !== "object" || value === null) return value;
    const entries = Object.entries(value);
    const own = Object.fromEntries(entries.map(([key, inner]) => [key, walk(inner)]));
    return "expression" in value && typeof value.expression === "string" && !("imports" in value)
      ? { ...own, imports }
      : own;
  };
  return walk(edit) as T;
}
