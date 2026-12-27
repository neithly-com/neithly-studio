import { z } from "zod";

import { commitDraftsSchema, deployDevSchema, mergeMergeRequestSchema } from "./repository";
import { heldWarningSchema } from "./repository-problems";

// What an API key asks of a person (ADR 0111): an action its warnings hold, kept until that person
// authorises it in the console, or refuses.

/** Asks the person of the key when a warning holds the action: a key alone reads it. */
const askConfirmation = z.boolean().optional();

/**
 * What the assistant itself found wrong with the code, that the API does not read: it holds the
 * action as a warning does, and is shown to the person as said by the assistant.
 */
const reported = z.array(z.string().trim().min(1).max(500)).max(50).optional();

export const askedCommitSchema = commitDraftsSchema.extend({ askConfirmation, reported });
export const askedMergeSchema = mergeMergeRequestSchema.extend({ askConfirmation, reported });
export const askedDeploySchema = deployDevSchema.unwrap().extend({ askConfirmation }).prefault({});

export type AskedCommit = z.output<typeof askedCommitSchema>;
export type AskedMerge = z.output<typeof askedMergeSchema>;
export type AskedDeploy = z.output<typeof askedDeploySchema>;

/** The action a person authorises: this one, on these commits, and no other. */
export const heldActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("merge"),
    source: z.string(),
    target: z.string(),
    expected: mergeMergeRequestSchema.shape.expected,
  }),
  z.object({
    kind: z.literal("commit"),
    branch: z.string(),
    /** The commit the drafts go over. */
    parent: z.string(),
    message: z.string(),
    paths: z.array(z.string()),
  }),
  z.object({ kind: z.literal("deploy"), branch: z.string(), commit: z.string().nullable() }),
]);
export type HeldAction = z.infer<typeof heldActionSchema>;

export const confirmationStateSchema = z.enum([
  /** Shown in the console: the person has not answered. */
  "waiting",
  /** Authorised, and being done. */
  "running",
  "done",
  "refused",
  /** Nobody answered in time. */
  "expired",
  /** Authorised, but the code or its warnings changed since: nothing was done. */
  "stale",
  /** Authorised, and it did not go through: `failure` says why. */
  "failed",
]);

export const confirmationSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  /** The name of the API key that asks. */
  keyName: z.string(),
  action: heldActionSchema,
  warnings: z.array(heldWarningSchema).min(1),
  askedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  state: confirmationStateSchema,
  /** What was made, once `done`: the commit of a commit or a merge, the job of a deploy. */
  result: z.object({ commit: z.string().optional(), jobId: z.uuid().optional() }).optional(),
  /** Why nothing was done, or not all of it, when `stale` or `failed`. */
  failure: z.object({ problem: z.string(), message: z.string() }).optional(),
});
export type Confirmation = z.infer<typeof confirmationSchema>;

export const confirmationsSchema = z.object({ confirmations: z.array(confirmationSchema) });

export const confirmationParamsSchema = z.object({
  projectId: z.uuid(),
  confirmationId: z.uuid(),
});
export type ConfirmationParams = z.output<typeof confirmationParamsSchema>;
