import type { SettingDefinition, SettingsOf } from "../settings/setting";

/** What a condition of `include` or `exclude` is asked about. */
export type ConditionContext<S> = { settings: S; target: string };
export type Condition<S> = (context: ConditionContext<S>) => boolean;

/** What JSON holds. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** A condition true for the applications of one kind: files of that framework only. */
export const target =
  (kind: string): Condition<unknown> =>
  (context) =>
    context.target === kind;

export type ExtensionDefinition<D extends Record<string, SettingDefinition>> = {
  /** `owner/name`: the owner of its GitHub repository at the first publication, then fixed for good. */
  id: string;
  name: string;
  version: string;
  /** The language you write its texts in: `fr`. English when not said. */
  language?: string;
  /** One sentence, shown on its card. */
  description?: string;
  /** An SPDX id: `MIT`. */
  license?: string;
  /** Its images, by their path in the folder: a PNG of 256 × 256, and one of 1280 × 320. */
  icon?: string;
  banner?: string;
  author?: string;
  categories?: readonly string[];
  keywords?: readonly string[];
  /** The hosts it calls. The rest of what it touches is read from its files. */
  permissions?: { network?: readonly string[] };
  /** The kinds of application it is added to. */
  targets?: readonly string[];
  settings?: D;
  /** Patterns of paths copied only when their condition holds. */
  include?: Record<string, Condition<SettingsOf<D>>>;
  /**
   * The values a JSON file of the package starts with, by the settings chosen when it is added, at
   * their paths in the file: `{ "data/scope.json": ({ settings }) => ({ "groups.source": settings.groups }) }`.
   * Written once, when it is added: the file is the person's after that.
   */
  initial?: Record<
    string,
    (context: ConditionContext<SettingsOf<D>>) => Partial<Record<string, JsonValue>>
  >;
  /** Patterns of paths never copied: tests, fixtures. */
  exclude?: readonly string[];
  [presentation: string]: unknown;
};

export function defineExtension<const D extends Record<string, SettingDefinition> = {}>(
  definition: ExtensionDefinition<D>,
): ExtensionDefinition<D> & { kind: "extension" };
export function defineExtension(
  definition: ExtensionDefinition<Record<string, SettingDefinition>>,
) {
  const { settings } = definition;
  if (settings === undefined) return { kind: "extension" as const, ...definition };
  const named = Object.fromEntries(
    Object.entries(settings).map(([name, setting]) => [
      name,
      withVariable(definition.id, name, setting),
    ]),
  );
  return { kind: "extension" as const, ...definition, settings: named };
}

const upperSnake = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .toUpperCase();

/** A setting kept in a variable, with the name of that variable: `BASIC_AUTH_TOKEN_TTL`. */
function withVariable(id: string, name: string, setting: SettingDefinition): SettingDefinition {
  if (setting.type === "boolean" || setting.type === "choice" || setting.env !== undefined) {
    return setting;
  }
  return {
    ...setting,
    env: `${upperSnake(id.slice(id.lastIndexOf("/") + 1))}_${upperSnake(name)}`,
  };
}
