import { z } from "zod";

// The version of the tool an instance runs, and the newer one of the branch it follows (ADR 0040).

/**
 * What the check could say:
 * - `off`: turned off (`UPDATE_CHECK=off`), nothing is asked of GitHub;
 * - `source`: an image built by hand, or the tool run from a clone, which does not know its version;
 * - `unreachable`: GitHub gave no answer, as offline: the console shows nothing;
 * - `current`: no newer version on the channel;
 * - `available`: a newer one, described by `latest`.
 */
export const TOOL_CHECKS = ["off", "source", "unreachable", "current", "available"] as const;

export const toolVersionSchema = z.object({
  /** The release tag, or the short commit of an image of another branch; null when unknown. */
  version: z.string().nullable(),
  commit: z.string().nullable(),
  /** The branch it follows: `main` (the releases) by default. */
  channel: z.string(),
  /** The image to pull for the newer version of the channel; null for a tool built by hand. */
  image: z.string().nullable(),
  check: z.enum(TOOL_CHECKS),
  /** When GitHub last answered, or was last tried. */
  checkedAt: z.iso.datetime({ offset: true }).nullable(),
  latest: z
    .object({
      version: z.string(),
      url: z.url(),
      publishedAt: z.iso.datetime({ offset: true }).nullable(),
      /** The notes of a release, in Markdown: for `main`. */
      notes: z.string().nullable(),
      /** The commits since the running one, newest first, at most 20: for another branch. */
      commits: z.array(z.object({ commit: z.string(), subject: z.string() })),
      /** How many commits the newer version has over the running one, when known. */
      ahead: z.number().int().nullable(),
    })
    .nullable(),
});

export type ToolVersion = z.output<typeof toolVersionSchema>;
