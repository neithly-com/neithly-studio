import type { SettingDefinition, SettingsOf } from "../settings/setting";

/** What a condition of `include` or `exclude` is asked about. */
export type ConditionContext<S> = { settings: S; target: string };
export type Condition<S> = (context: ConditionContext<S>) => boolean;

/** A condition true for the applications of one kind: files of that framework only. */
export const target =
  (kind: string): Condition<unknown> =>
  (context) =>
    context.target === kind;

export type ExtensionDefinition<D extends Record<string, SettingDefinition>> = {
  /** `owner/name`, the owner of its GitHub repository. */
  id: string;
  name: string;
  version: string;
  description?: string;
  targets?: readonly string[];
  settings?: D;
  /** Patterns of paths copied only when their condition holds. */
  include?: Record<string, Condition<SettingsOf<D>>>;
  /** Patterns of paths never copied: tests, fixtures. */
  exclude?: readonly string[];
  [presentation: string]: unknown;
};

export function defineExtension<const D extends Record<string, SettingDefinition> = {}>(
  definition: ExtensionDefinition<D>,
) {
  return { kind: "extension" as const, ...definition };
}
