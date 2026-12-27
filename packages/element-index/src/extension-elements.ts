import type { SyntaxNode } from "@lezer/common";

import { stepsOfRun, type WorkflowStep } from "./extension-workflow-steps";
import { importsOf } from "./read-file";
import { fieldsOf, shapeOf } from "./schema-fields";
import { argumentsOf, children, type Source } from "./syntax";
import type { IndexedEvent, Location } from "./types";
import { calleeOf } from "./workflow";

/**
 * A workflow of an extension (ADR 0097): `export default workflow("Thank the customer", { … })`.
 * Apart from those of the project, which are edited, versioned and declared in a module: the tool
 * versions this one, and the engine names it by its `slug`.
 */
export interface IndexedExtensionWorkflow {
  kind: "extension-workflow";
  path: string;
  at: Location;
  /** The default export of its file has no name. */
  declaredAs?: undefined;
  /** What the engine calls it: `acme--stripe--thank-customer`. */
  slug: string;
  extension: string;
  /** The text its extension shows it by; the same in both languages when it gives one. */
  label?: { en: string; fr: string };
  /**
   * What it does, in order, when the reader understood all of it (`step`, `sleep`, `waitFor`,
   * `emit` and nothing else); absent otherwise, and the preview names it without drawing it.
   */
  drawn?: WorkflowStep[];
}

const SDK = /^(?:@neithly-com\/sdk|@repo\/extension-sdk)(\/table)?$/;
/** Whether `name` is that of the SDK: a project may have a function of its own by that name. */
export const fromSdk = (name: string, source: Source) => SDK.exec(importsOf(source)[name] ?? "");

/** A text of an extension: one string, or `{ en, fr }`. */
export function labelOf(node: SyntaxNode | undefined, source: Source) {
  const text = source.string(node);
  if (text !== undefined) return { en: text, fr: text };
  const both = source.properties(node);
  const en = source.string(both.get("en"));
  const fr = source.string(both.get("fr"));
  return en === undefined || fr === undefined ? undefined : { en, fr };
}

/** A file of the package of an extension, `packages/<owner>--<name>/`, and its place there. */
export const IN_EXTENSION = /^packages\/([^/]+--[^/]+)\/(.+)$/;

/** The call a file exports by default, with that export: `export default node(…)`. */
export function defaultCall(source: Source) {
  const exported = source.top
    .getChildren("ExportDeclaration")
    .find((node) => children(node).some((child) => source.of(child) === "default"));
  const call = exported && children(exported).find((child) => child.name === "CallExpression");
  return call && { call, exported };
}

/**
 * The event of an extension (ADR 0097): `export default event("Payment received", { … })`, whose
 * file names it. None when written otherwise.
 */
export function readExtensionEvent(
  path: string,
  extension: string,
  own: string,
  source: Source,
): IndexedEvent[] {
  const found = defaultCall(source);
  if (!found || source.path(calleeOf(found.call))?.join(".") !== "event") return [];
  if (!fromSdk("event", source)) return [];
  const [text, content] = argumentsOf(found.call);
  const label = labelOf(text, source);
  const fields = content?.name === "ObjectExpression" ? fieldsOf(content, source) : undefined;
  const schema = fields ? { fields } : shapeOf(content, source);
  const shape = content?.name === "CallExpression" ? argumentsOf(content)[0] : content;
  return [
    {
      kind: "event",
      path,
      at: source.at(found.exported),
      name: `${extension}.${own.slice(own.lastIndexOf("/") + 1).replace(/\.event\.ts$/, "")}`,
      fields: [...source.properties(shape).keys()],
      ...(schema ? { schema } : {}),
      extension,
      ...(label ? { label } : {}),
      ...(own.startsWith("kept/") ? { kept: true as const } : {}),
    },
  ];
}

/**
 * The workflow of an extension (ADR 0097), whose file names it. None when written otherwise, nor in
 * `kept/`: the code of a former version is there for the runs that began with it.
 */
export function readExtensionWorkflow(path: string, source: Source): IndexedExtensionWorkflow[] {
  const [, extension, own] = IN_EXTENSION.exec(path) ?? [];
  const found = defaultCall(source);
  if (extension === undefined || own === undefined || own.startsWith("kept/") || !found) return [];
  if (source.path(calleeOf(found.call))?.join(".") !== "workflow") return [];
  if (!fromSdk("workflow", source)) return [];
  const given = argumentsOf(found.call);
  const label = labelOf(given[0], source);
  // The function is the last argument: `workflow(name, start, async ({ step }) => …)`.
  const drawn = stepsOfRun(given.at(-1), source);
  const file = own.slice(own.lastIndexOf("/") + 1).replace(/\.workflow\.ts$/, "");
  return [
    {
      kind: "extension-workflow",
      path,
      at: source.at(found.exported),
      slug: `${extension}--${file}`,
      extension,
      ...(label ? { label } : {}),
      ...(drawn ? { drawn } : {}),
    },
  ];
}
