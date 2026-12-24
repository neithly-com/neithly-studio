import { z } from "zod";

import { branchNameSchema } from "./repository";

/**
 * The screens extensions bring to a branch (ADR 0090), read from its head and its changes. The body
 * of a screen is checked by the console with the format of `@repo/extensions/screens`.
 */

export const extensionScreensQuerySchema = z.object({ branch: branchNameSchema });

export const extensionScreensSchema = z.object({
  branch: z.string(),
  screens: z.array(
    z.object({
      /** The folder of its package, `packages/<extension>`. */
      extension: z.string(),
      screen: z.record(z.string(), z.unknown()),
    }),
  ),
  /** What the tool does not draw, and why: shown with a way to restore the official version. */
  hidden: z.array(
    z.object({
      extension: z.string(),
      reason: z.enum(["unknown", "revoked", "modified", "extra_file", "no_registry"]),
      /** The version its lock says. */
      version: z.string(),
    }),
  ),
  problems: z.array(z.object({ file: z.string(), message: z.string() })),
  /** The texts of each extension by language and key, from its `locales/<language>.json`. */
  locales: z.array(
    z.object({
      extension: z.string(),
      messages: z.record(z.string(), z.record(z.string(), z.string())),
    }),
  ),
  /** The documents each extension declares: the files its screens may write, with their limits. */
  documents: z.array(
    z.object({
      extension: z.string(),
      declarations: z.array(
        z.object({
          id: z.string(),
          file: z.string(),
          maxBytes: z.number(),
          shared: z.boolean(),
          default: z.json(),
        }),
      ),
    }),
  ),
  /** The registry is past its date: "not rechecked". */
  stale: z.boolean(),
});
export type ExtensionScreens = z.infer<typeof extensionScreensSchema>;

/** A value a screen writes into a document of its extension (ADR 0090). */
export const extensionDocumentSchema = z.object({
  branch: branchNameSchema,
  /** The folder of the package, `packages/<extension>`: only one whose screens the tool draws. */
  extension: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /** The file in the `data/` folder of that package. */
  file: z.string().regex(/^[a-z0-9][a-z0-9-]*\.json$/),
  value: z.json(),
});

export const writtenExtensionDocumentSchema = z.object({
  path: z.string(),
  updatedAt: z.string(),
});

/** Puts the official files of a hidden extension back into the changes of a branch. */
export const restoreExtensionSchema = z.object({
  branch: branchNameSchema,
  extension: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
});

export const restoredExtensionSchema = z.object({
  /** The files written as drafts, and the extra files marked deleted. */
  written: z.array(z.string()),
  deleted: z.array(z.string()),
});
