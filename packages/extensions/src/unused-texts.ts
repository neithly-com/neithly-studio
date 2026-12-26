import type { Extension } from "./extension";
import { type Component, keyOf, keysOf, readLocales, readScreens } from "./screens";

/** The translations of texts that neither the code of an extension nor its screens have any more. */
export function unusedTexts(
  files: Record<string, string>,
  removal: Extension["removal"],
  texts: readonly string[],
): string[] {
  const used = new Set(texts);
  for (const one of readScreens(files).screens) {
    for (const key of keysOf(one.body as Component[], one.title)) used.add(key);
  }
  const columns = removal?.list?.columns.flatMap((column) => Object.values(column)) ?? [];
  for (const said of [removal?.title, removal?.text, ...columns]) {
    const key = typeof said === "object" ? keyOf(said) : undefined;
    if (key !== undefined) used.add(key);
  }
  return Object.entries(readLocales(files).messages).flatMap(([language, messages]) =>
    Object.keys(messages)
      .filter((key) => !used.has(key))
      .map((key) => `locales/${language}.json: nothing says "${key}" any more: remove it`),
  );
}
