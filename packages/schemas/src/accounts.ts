import { z } from "zod";

import { say } from "./say";

// The accounts of the tool and their sessions (ADR 0039), as its API and its pages share them.

/** The shortest password; no rule of composition, which only makes people write it down. */
export const PASSWORD_MIN = 8;
/** scrypt reads all of it: a bound, so that a huge one costs nothing. */
export const PASSWORD_MAX = 200;

export const ROLES = ["admin", "developer", "reader"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

const emailSchema = z
  .email({ error: () => say("common.email") })
  .max(320)
  .transform((email) => email.toLowerCase());

const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, { error: () => say("account.password") })
  .max(PASSWORD_MAX, { error: () => say("common.maxCharacters", { max: String(PASSWORD_MAX) }) });

export const accountSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: roleSchema,
});
export type Account = z.infer<typeof accountSchema>;

/**
 * Where the browser stands: `accounts` false while the tool has none (the first one is to make),
 * and the account it is signed in with, if any.
 */
export const sessionStateSchema = z.object({
  accounts: z.boolean(),
  account: accountSchema.nullable(),
});
export type SessionState = z.infer<typeof sessionStateSchema>;

export const firstAccountSchema = z.object({
  email: emailSchema,
  name: z
    .string()
    .trim()
    .min(1, { error: () => say("account.name") })
    .max(100, { error: () => say("account.name") }),
  password: passwordSchema,
});

/** No rule on the password here: one made before a rule changed still signs in. */
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX),
});
