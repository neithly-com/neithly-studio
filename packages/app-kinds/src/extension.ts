import { z } from "zod";

import { APPLICATION_FAMILIES, type AppKind, CAPABILITIES } from "./index";

/**
 * An extension (ADR 0032): a folder whose `extension.json` says its type, then what that type
 * needs. Every extension, whatever its type, has this one format and is installed in one place;
 * `app-kind`, a kind of application in another language than TypeScript, is the first type.
 */

/** Lowercase words joined by dashes: what an extension, and the kind it brings, is known by. */
const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const command = z.array(z.string().min(1)).min(1);

const appKindExtension = z.object({
  id: z.string().regex(ID).max(40),
  name: z.string().min(1).max(60),
  version: z.string().min(1).max(40),
  type: z.literal("app-kind"),
  appKind: z
    .object({
      family: z.enum(APPLICATION_FAMILIES),
      language: z.string().regex(ID),
      capabilities: z.array(z.enum(CAPABILITIES)),
      run: z
        .object({
          built: z.string().min(1),
          start: command,
          migrate: z.object({ requires: z.string().min(1), command }).optional(),
        })
        .optional(),
    })
    // The console asks a family what it can do: every API serves the admin API, every API runs.
    .refine((kind) => kind.family !== "api" || kind.capabilities.includes("admin"), {
      message: "An API serves the admin API: its capabilities list admin",
    })
    .refine((kind) => kind.family !== "api" || kind.run !== undefined, {
      message: "An API says how Dev runs it",
    }),
});

export const extensionSchema = z.discriminatedUnion("type", [appKindExtension]);
export type Extension = z.infer<typeof extensionSchema>;

/**
 * The kind an extension of type `app-kind` brings. It is never told by its dependencies: a folder
 * is of it only when its `package.json` names it (`"nocode": { "kind": "<id>" }`).
 */
export function kindOfExtension(extension: Extension): AppKind {
  const { family, language, capabilities, run } = extension.appKind;
  return { id: extension.id, label: extension.name, family, language, capabilities, run };
}

/**
 * The kinds of the extensions read, each `extension.json` parsed, after the built-in ones, and the
 * folder each came from: those that do not parse, or would take the id of a kind already known, are
 * left out, with why.
 */
export function withExtensions(
  builtIn: readonly AppKind[],
  read: readonly { folder: string; manifest: unknown }[],
) {
  const kinds = [...builtIn];
  const added: { folder: string; kind: AppKind }[] = [];
  const problems: { folder: string; problem: string }[] = [];
  for (const { folder, manifest } of read) {
    const parsed = extensionSchema.safeParse(manifest);
    if (!parsed.success) {
      problems.push({ folder, problem: z.prettifyError(parsed.error) });
    } else if (kinds.some((kind) => kind.id === parsed.data.id)) {
      problems.push({ folder, problem: `A kind ${parsed.data.id} is known already` });
    } else {
      const kind = kindOfExtension(parsed.data);
      kinds.push(kind);
      added.push({ folder, kind });
    }
  }
  return { kinds, added, problems };
}
