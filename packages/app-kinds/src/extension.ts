import { z } from "zod";

import { APPLICATION_FAMILIES, type AppKind, CAPABILITIES } from "./index";

/**
 * An extension (ADR 0036): a folder whose `extension.json` says its type, then what that type
 * needs. Every extension, whatever its type, has this one format and is installed in one place;
 * `app-kind`, a kind of application in another language than TypeScript, is the first type.
 */

/** Lowercase words joined by dashes: what an extension, and the kind it brings, is known by. */
const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const command = z.array(z.string().min(1)).min(1);

/** A folder inside the archive: relative, without `..`. */
const inside = z
  .string()
  .min(1)
  .refine((path) => !path.startsWith("/") && !path.split(/[\\/]/).includes(".."), {
    message: "A folder inside the archive",
  });

const tool = z.object({
  name: z.string().regex(ID).max(40),
  version: z
    .string()
    .regex(/^[0-9A-Za-z.+_-]+$/)
    .max(40),
  // Neither the PATH nor HOME, which the executor sets itself.
  env: z
    .record(
      z
        .string()
        .regex(/^[A-Z][A-Z0-9_]*$/)
        .refine((name) => !["PATH", "HOME"].includes(name), {
          message: "PATH and HOME are the executor's",
        }),
      z.string(),
    )
    .optional(),
  downloads: z.record(
    z.string().regex(/^[a-z0-9]+-[a-z0-9]+$/),
    z.object({
      url: z.url({ protocol: /^https$/ }),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      bin: inside,
    }),
  ),
});

const appKindExtension = z.object({
  id: z.string().regex(ID).max(40),
  name: z.string().min(1).max(60),
  version: z.string().min(1).max(40),
  /** One sentence, shown on its card. */
  description: z.string().max(200).optional(),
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
      toolchain: z.array(tool).optional(),
      languageServer: z
        .object({
          command,
          languageId: z.string().regex(ID),
          extensions: z.array(z.string().regex(/^[a-z0-9]+$/)).min(1),
        })
        .optional(),
    })
    // The console asks a family what it can do: every API serves the admin API, every API runs.
    .refine((kind) => kind.family !== "api" || kind.capabilities.includes("admin"), {
      message: "An API serves the admin API: its capabilities list admin",
    })
    .refine((kind) => kind.family !== "api" || kind.run !== undefined, {
      message: "An API says how Dev runs it",
    })
    // It starts once the folder is built: what says it is.
    .refine((kind) => kind.languageServer === undefined || kind.run !== undefined, {
      message: "A kind with a language server says how its folder is built (run.built)",
    }),
});

// One branch per type. `module` (functions, workflows and nodes added to a project, #659) is the
// next one planned.
export const extensionSchema = z.discriminatedUnion("type", [appKindExtension]);
export type Extension = z.infer<typeof extensionSchema>;

/**
 * The kind an extension of type `app-kind` brings. It is never told by its dependencies: a folder
 * is of it only when its `package.json` names it (`"nocode": { "kind": "<id>" }`).
 */
export function kindOfExtension(extension: Extension): AppKind {
  const { family, language, capabilities, run, toolchain, languageServer } = extension.appKind;
  return {
    id: extension.id,
    label: extension.name,
    family,
    language,
    capabilities,
    ...(run ? { run } : {}),
    ...(toolchain ? { toolchain } : {}),
    ...(languageServer ? { languageServer } : {}),
  };
}

/** What is wrong with a manifest, one line per issue, each where it is: as the API and the logs say it. */
export function issuesOf(error: z.ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
    )
    .join("; ");
}
