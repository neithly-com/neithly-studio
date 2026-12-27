import { asksTables, type Lock } from "@repo/extensions/apply";
import { type Messages, readLocales } from "@repo/extensions/screens";
import { readExtensionFile, type InstalledExtension } from "@repo/extensions/store";
import { needLabelKey, translationsOf, typeLabelKey } from "@repo/extensions/type-texts";
import type { ExtensionPreview } from "@repo/schemas";

/**
 * The labels of the table types an extension asks for, in the languages of the console (ADR 0100):
 * read from the `locales/<language>.json` of the extension each time the types are said, so that the
 * plan, the lock and their versions stay as they are. What the author wrote in the code is the
 * default, and says itself when a language has no key.
 */

type Types = ExtensionPreview["tableTypes"];

/** The texts of each extension by its key, then by language: what its `locales/` say. */
export type TypeLocales = ReadonlyMap<string, Messages>;

/** The languages of the console. */
const LANGUAGES = ["en", "fr"] as const;

/** What an extension holds, by the path in its folder: the text, or none. */
type FileOf = (path: string) => string | undefined;

/** The `locales/` of each extension given. A file that cannot be read leaves its language out: the code's text shows. */
function localesOf(files: Iterable<readonly [string, FileOf]>): TypeLocales {
  return new Map(
    [...files].map(([key, fileOf]) => [
      key,
      readLocales(
        Object.fromEntries(
          LANGUAGES.flatMap((language) => {
            const path = `locales/${language}.json`;
            const text = fileOf(path);
            return text === undefined ? [] : [[path, text] as const];
          }),
        ),
      ).messages,
    ]),
  );
}

/** The locales of the extensions of a branch that ask for tables: copied under `packages/<key>/`. */
export async function branchLocales(
  lock: Lock,
  readFile: (path: string) => Promise<string | undefined>,
): Promise<TypeLocales> {
  const keys = Object.keys(lock.extensions).filter((key) => {
    const locked = lock.extensions[key];
    return locked !== undefined && asksTables(locked);
  });
  const held = await Promise.all(
    keys.map(async (key) => {
      const texts = new Map<string, string | undefined>(
        await Promise.all(
          LANGUAGES.map(
            async (language) =>
              [
                `locales/${language}.json`,
                await readFile(`packages/${key}/locales/${language}.json`),
              ] as const,
          ),
        ),
      );
      return [key, (path: string) => texts.get(path)] as const;
    }),
  );
  return localesOf(held);
}

/** The types of a preview with their labels translated, from the versions being added: those of the store. */
export const labelled = (
  types: Types,
  inputs: readonly { step: { key: string }; stored: InstalledExtension }[],
) =>
  withLabels(
    types,
    localesOf(
      inputs.map(
        ({ step, stored }) => [step.key, (path) => readExtensionFile(stored, path)] as const,
      ),
    ),
  );

/** The name of a type, as the files of its extension call it: `groups` of `acme--teams:groups`. */
const nameOfType = (type: string) => type.slice(type.lastIndexOf(":") + 1);

/**
 * The types with `labels` beside each label: that of a type from the extension that brings it, that
 * of a column from the extension that asks for it. The name of the people is the console's own.
 */
export function withLabels(types: Types, locales: TypeLocales): Types {
  const say = (extension: string, key: string) => {
    const labels = translationsOf(locales.get(extension) ?? {}, key);
    return labels === undefined ? {} : { labels };
  };
  return types.map((one) => {
    const name = nameOfType(one.type);
    return {
      ...one,
      ...(one.extension ? say(one.extension.key, typeLabelKey(name)) : {}),
      asked: one.asked.map((entry) => ({
        ...entry,
        columns: entry.columns.map((column) => ({
          ...column,
          ...say(entry.extension.key, needLabelKey(name, column.name)),
        })),
      })),
    };
  });
}
