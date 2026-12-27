import type { ElementIndex } from "#src/api/generated/api.schemas";
import { i18n } from "#src/i18n/i18n";

type Element = ElementIndex["elements"][number];

/** The kind an element is listed under: a workflow of an extension with those of the project. */
export const listedAs = (element: Element) =>
  element.kind === "extension-workflow" ? "workflow" : element.kind;

/** The text an extension shows its workflow by, in the language of the console. */
export const extensionLabel = (label: { en: string; fr: string } | undefined) =>
  label?.[i18n.language.startsWith("fr") ? "fr" : "en"];
