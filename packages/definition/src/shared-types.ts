import type { SharedType } from "./documents";
import type { Fields } from "./fields";

/** Reports a problem of a document: its path inside, a code and a message. */
type Say = (path: string, code: string, message: string) => void;

/**
 * The fields of a document with those of the shared types it uses (ADR 0047), in the order of
 * `uses`, its own after them. A field named twice, by two types or by a type and the document, is
 * refused: whichever won, the other would be silently lost. The merged fields are what every
 * other check, and the generator, read, so a shared type needs nothing of them.
 */
export function withSharedTypes(
  own: Fields | undefined,
  uses: string[] | undefined,
  types: Map<string, SharedType>,
  say: Say,
  where: "input" | "payload",
): Fields | undefined {
  if (uses === undefined || uses.length === 0) {
    return own;
  }
  const merged: Fields = {};
  const from = new Map<string, string>();
  const add = (name: string, field: Fields[string], source: string) => {
    if (name in merged) {
      say(
        `${where}.${name}`,
        "duplicate_field",
        `${name} comes from ${from.get(name)} and from ${source}`,
      );
      return;
    }
    merged[name] = field;
    from.set(name, source);
  };
  uses.forEach((id, index) => {
    const type = types.get(id);
    if (type === undefined) {
      say(`uses.${index}`, "unknown_type", `Unknown type: ${id}`);
      return;
    }
    for (const [name, field] of Object.entries(type.fields)) {
      add(name, field, `the type ${id}`);
    }
  });
  for (const [name, field] of Object.entries(own ?? {})) {
    add(name, field, "the document");
  }
  return merged;
}
