import { isMap, isPair, isScalar, isSeq, parse, parseDocument, visit } from "yaml";

// Its own entry point (`@repo/schemas/builds`): the console does not load a YAML reader.
// What `pnpm-workspace.yaml` decides on the install scripts (ADR 0089), read as YAML: pnpm writes
// `permissions: { name: { build: false } }`, or `allowBuilds: { name: false }` in a file that has no
// `permissions` block, and a person may write either in any form YAML has (flow style, any
// indentation, a comment ending a line). Never written: pnpm does that, as the project's user.

/**
 * The packages the file decides on, each allowed (true) or blocked (false). undefined when the
 * text is not YAML: no decision can be read from it.
 */
export function buildDecisions(workspace: string): Map<string, boolean> | undefined {
  let document: unknown;
  try {
    document = parse(workspace);
  } catch {
    return undefined;
  }
  const decisions = new Map<string, boolean>();
  if (typeof document !== "object" || document === null) return decisions;
  const { permissions, allowBuilds } = document as Record<string, unknown>;
  if (typeof permissions === "object" && permissions !== null) {
    for (const [name, entry] of Object.entries(permissions)) {
      const build = (entry as { build?: unknown } | null)?.build;
      if (typeof build === "boolean") decisions.set(name, build);
    }
  }
  if (typeof allowBuilds === "object" && allowBuilds !== null) {
    for (const [name, allowed] of Object.entries(allowBuilds)) {
      if (typeof allowed === "boolean" && !decisions.has(name)) decisions.set(name, allowed);
    }
  }
  // The older spellings of the same allowance: a developer must not get round the rule with them.
  const legacy = (document as Record<string, unknown>).onlyBuiltDependencies;
  if (Array.isArray(legacy)) {
    for (const name of legacy) {
      if (typeof name === "string" && !decisions.has(name)) decisions.set(name, true);
    }
  }
  if ((document as Record<string, unknown>).dangerouslyAllowAllBuilds === true) {
    decisions.set("*", true);
  }
  return decisions;
}

/** The keys of `pnpm-workspace.yaml` that decide on install scripts, in any case or spelling. */
const GUARDED = new Set([
  "allowbuilds",
  "permissions",
  "dangerouslyallowallbuilds",
  "onlybuiltdependencies",
  "neverbuiltdependencies",
  "ignoredbuiltdependencies",
]);
const normal = (key: string) => key.toLowerCase().replace(/[-_]/g, "");

/**
 * Why a commit of `pnpm-workspace.yaml` by someone who is not an admin must be refused, or
 * undefined when it cannot allow an install script (ADR 0089). It does not look for what is new:
 * pnpm reads YAML as 1.1 (`yes`, merge keys) where `yaml` reads 1.2, so a form one reader sees as
 * a blocked package the other runs. The rule is the strict one: the blocks that decide on scripts
 * may change only toward blocking, and only in forms both readers read the same, which are plain
 * `true` and `false`, names and maps. An anchor, an alias, a merge key, a value that is not a
 * boolean, a shape not known, a file that is not YAML: refused. A removal of an allowance, and
 * the entries of a package blocked, pass. A file already written in a refused form (by an admin,
 * say) refuses every later commit of a non-admin on it, even one that leaves the blocks alone: the
 * message says to change it back or ask an admin, and a softer rule would need an issue of its own.
 */
export function scriptRuleRefusal(before: string | undefined, after: string): string | undefined {
  if (before === after) return undefined;
  const now = guarded(after);
  if (typeof now === "string") return now;
  const was = before === undefined ? { allowed: new Set<string>(), text: "" } : guarded(before);
  // A file that was not readable before allowed nothing that can be told: all of it is new.
  const known = typeof was === "string" ? { allowed: new Set<string>(), text: "" } : was;
  if (now.text === known.text) return undefined;
  const added = [...now.allowed].filter((name) => !known.allowed.has(name));
  return added.length > 0 ? `it allows the install script of ${added.join(", ")}` : undefined;
}

/** The allowed names the blocks of a text hold, and the text of those blocks; or why it is refused. */
function guarded(text: string): { allowed: Set<string>; text: string } | string {
  const document = parseDocument(text, { merge: false, uniqueKeys: false });
  if (document.errors.length > 0) return "pnpm-workspace.yaml is not YAML that can be read";
  const root = document.contents;
  if (root === null) return { allowed: new Set(), text: "" };
  if (!isMap(root)) return "pnpm-workspace.yaml is not a map of settings";
  const allowed = new Set<string>();
  const kept: unknown[] = [];
  for (const pair of root.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : undefined;
    if (key === "<<" || key === undefined)
      return "pnpm-workspace.yaml has a merge key or a key that is not text";
    if (!GUARDED.has(normal(key))) continue;
    let odd: string | undefined;
    visit(pair.value, {
      Alias() {
        odd = "an alias";
      },
      Node(_key, node) {
        if ("anchor" in node && node.anchor) odd = "an anchor";
        if (isPair(node) && isScalar(node.key) && node.key.value === "<<") odd = "a merge key";
      },
    });
    if (odd !== undefined) return `${key} uses ${odd}`;
    const value = pair.value;
    const kind = normal(key);
    const bad = () => `${key} has a form that cannot be checked`;
    if (kind === "dangerouslyallowallbuilds") {
      if (!isScalar(value) || typeof value.value !== "boolean") return bad();
      if (value.value) allowed.add("*");
    } else if (kind === "allowbuilds") {
      if (!isMap(value)) return bad();
      for (const entry of value.items) {
        if (
          !isScalar(entry.key) ||
          !isScalar(entry.value) ||
          typeof entry.value.value !== "boolean"
        ) {
          return bad();
        }
        if (entry.value.value) allowed.add(String(entry.key.value));
      }
    } else if (kind === "permissions") {
      if (!isMap(value)) return bad();
      for (const entry of value.items) {
        if (!isScalar(entry.key) || !isMap(entry.value)) return bad();
        for (const field of entry.value.items) {
          if (!isScalar(field.key) || !isScalar(field.value)) return bad();
          if (field.key.value === "build") {
            if (typeof field.value.value !== "boolean") return bad();
            if (field.value.value) allowed.add(String(entry.key.value));
          }
        }
      }
    } else if (kind === "onlybuiltdependencies") {
      if (!isSeq(value)) return bad();
      for (const item of value.items) {
        if (!isScalar(item) || typeof item.value !== "string") return bad();
        allowed.add(item.value);
      }
    } else if (kind === "neverbuiltdependencies" || kind === "ignoredbuiltdependencies") {
      if (!isSeq(value)) return bad();
    }
    kept.push([key, pair.value?.toJSON?.() ?? null]);
  }
  return { allowed, text: JSON.stringify(kept) };
}

/**
 * The text without the decisions on the named packages, in the two blocks pnpm writes
 * (`permissions` and `allowBuilds`); a block left empty goes too. undefined when nothing changes,
 * or when the file is not YAML that can be read: it is then left as it is, never rewritten blind.
 */
export function withoutDecisions(workspace: string, names: Set<string>): string | undefined {
  const document = parseDocument(workspace, { merge: false, uniqueKeys: false });
  if (document.errors.length > 0 || !isMap(document.contents)) return undefined;
  let changed = false;
  for (const key of ["permissions", "allowBuilds"]) {
    const block = document.get(key, true);
    if (!isMap(block)) continue;
    const before = block.items.length;
    block.items = block.items.filter(
      (entry) => !(isScalar(entry.key) && names.has(String(entry.key.value))),
    );
    if (block.items.length === before) continue;
    changed = true;
    if (block.items.length === 0) document.delete(key);
  }
  return changed ? document.toString() : undefined;
}
