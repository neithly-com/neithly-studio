/** A text of an extension in each language of the console. */
export type Texts = { en: string; fr: string };

/** The translations of an extension: by language, then by the text as its code writes it. */
export type Translations = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * What the code of an extension says, in each language of the console: the translation, else the
 * English, else the text itself, in the language of its author (`base`). Whoever reads that language
 * is given the text itself, before the English.
 */
export function translate(text: string, translations: Translations, base = "en"): Texts {
  const written = (language: string) => {
    const texts = translations[language];
    // A text may be `constructor`: only what the file holds is a translation.
    return texts && Object.hasOwn(texts, text) ? texts[text] : undefined;
  };
  const english = base === "en" ? text : (written("en") ?? text);
  return { en: english, fr: base === "fr" ? text : (written("fr") ?? english) };
}
