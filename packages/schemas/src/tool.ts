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

// The update button (ADR 0046): the updater container beside the tool does the update, the API
// only relays it, for an admin.

export const TOOL_UPDATE_STEPS = [
  "pulling",
  "stopping",
  "backing_up",
  "replacing",
  "checking",
] as const;

/**
 * How an update ended: `up_to_date` and `updated` are the good ones; `rolled_back`, the previous
 * version runs again (the database was not restored); `failed`, nothing changed; `broken`, the
 * tool is down.
 */
export const TOOL_UPDATE_OUTCOMES = [
  "up_to_date",
  "updated",
  "rolled_back",
  "failed",
  "broken",
] as const;

export const toolUpdateSchema = z.object({
  /** Whether an updater is given to the API (`UPDATER_URL` and `UPDATER_SECRET`). */
  enabled: z.boolean(),
  /** Whether it answered: false while it is down, or not on the network of the tool. */
  reachable: z.boolean(),
  state: z.enum(["idle", "running", "finished"]).nullable(),
  step: z.enum(TOOL_UPDATE_STEPS).nullable(),
  outcome: z.enum(TOOL_UPDATE_OUTCOMES).nullable(),
  /** A code the console says in its words; `detail` is what Docker said. */
  reason: z.string().nullable(),
  detail: z.string().nullable(),
  /** The backup the update made: a file of the backups folder of the updater. */
  backup: z.string().nullable(),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});

export type ToolUpdate = z.output<typeof toolUpdateSchema>;

export const TOOL_DISK_LEVELS = ["ok", "low", "full"] as const;

export const toolDiskSchema = z.object({
  /** `low` under 2 GB free, `full` under 500 MB; `ok` also when the disk could not be read. */
  level: z.enum(TOOL_DISK_LEVELS),
  /** Bytes the tool can still write on the disk of its data; null when it could not be read. */
  free: z.number().int().nonnegative().nullable(),
  total: z.number().int().nonnegative().nullable(),
});

export type ToolDisk = z.output<typeof toolDiskSchema>;
