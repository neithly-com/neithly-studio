/** Fills `out` with the texts of a language file, nested ones by their path; says what is wrong. */
export function flattenTexts(
  value: unknown,
  prefix: string,
  out: Record<string, string>,
  depth: number,
): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value) || depth > 4)
    return "A language file is an object of texts, at most four levels deep";
  for (const [name, item] of Object.entries(value)) {
    const key = prefix ? `${prefix}.${name}` : name;
    if (typeof item === "string") {
      // The key of a text of the code is that text: its translation may be as long, and more.
      const most = Math.max(200, key.length * 2);
      if (item.length === 0 || item.length > most)
        return `The text of "${key}" must hold 1 to ${most} characters`;
      out[key] = item;
    } else {
      const bad = flattenTexts(item, key, out, depth + 1);
      if (bad) return bad;
    }
  }
  return undefined;
}
