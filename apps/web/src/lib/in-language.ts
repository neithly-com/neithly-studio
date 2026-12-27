import { i18n } from "#src/i18n/i18n";

/**
 * A text of an extension in the language of the console (ADR 0100, 0099): its translation when it
 * has one, else what its author wrote. Never the English of the console: an author who writes in
 * French is read in French by whoever reads French or has no translation.
 */
export function inLanguage(
  written: string,
  translations: Readonly<Record<string, string>> | undefined,
  language = i18n.language.slice(0, 2),
): string {
  return translations?.[language] ?? written;
}

/** What carries a description and, beside it, its translations: an extension, an item of the marketplace. */
interface Described {
  description: string | null;
  descriptions?: Readonly<Record<string, string>> | undefined;
}

/** The description of the first that has one, in the language shown; null when none has. */
export function describedIn(...items: readonly (Described | undefined)[]): string | null {
  const found = items.find((item) => item?.description != null);
  return found?.description == null ? null : inLanguage(found.description, found.descriptions);
}
