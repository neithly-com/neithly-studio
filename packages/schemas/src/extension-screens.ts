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
    }),
  ),
  problems: z.array(z.object({ file: z.string(), message: z.string() })),
  /** The registry is past its date: "not rechecked". */
  stale: z.boolean(),
});
export type ExtensionScreens = z.infer<typeof extensionScreensSchema>;
