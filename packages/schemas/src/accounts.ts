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

/** A person of the tool, as the admins see them. */
export const personSchema = accountSchema.extend({ createdAt: z.iso.datetime() });
export const peopleSchema = z.object({ people: z.array(personSchema) });
export type Person = z.infer<typeof personSchema>;

export const personParams = z.object({ accountId: z.uuid() });
export const newRoleSchema = z.object({ role: roleSchema });

/** The longest an invitation stays valid, in days: a link left in a chat does not live for ever. */
export const INVITATION_DAYS = 7;

export const newInvitationSchema = z.object({ role: roleSchema });

/** A pending invitation. Its link is shown once, when it is made: only its hash is kept. */
export const invitationSchema = z.object({
  id: z.uuid(),
  role: roleSchema,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export const invitationsSchema = z.object({ invitations: z.array(invitationSchema) });
export const createdInvitationSchema = invitationSchema.extend({
  /** The secret of the link, `/invitations/<token>` in the console. */
  token: z.string(),
});
export const invitationParams = z.object({ invitationId: z.uuid() });
export type Invitation = z.infer<typeof invitationSchema>;

/** What the page of an invitation shows before the account is made. */
export const invitationStateSchema = z.object({ role: roleSchema });
export const invitationToken = z.object({ token: z.string().min(20).max(200) });

export const acceptInvitationSchema = firstAccountSchema.extend({
  token: invitationToken.shape.token,
});

// The passkeys (ADR 0039): the browser asks the API for options, its authenticator answers them,
// and the answer, which the API verifies, is sent back. The shape of that answer is the
// authenticator's (WebAuthn): the API hands it to the library that checks it, which refuses
// what is not one.

const webauthnResponseSchema = z.looseObject({ id: z.string().min(1).max(1024) });

/** A passkey of the account, as its owner sees it; the key itself is never sent. */
export const passkeySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export const passkeysSchema = z.object({ passkeys: z.array(passkeySchema) });
export type Passkey = z.infer<typeof passkeySchema>;
export const passkeyParams = z.object({ passkeyId: z.uuid() });

/** An API key of the account, as its list shows it: never the key itself (ADR 0051). */
export const apiKeySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The first characters of the key, to tell it from the others. */
  prefix: z.string(),
  readOnly: z.boolean(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export const apiKeysSchema = z.object({ apiKeys: z.array(apiKeySchema) });
export type ApiKey = z.infer<typeof apiKeySchema>;
export const apiKeyParams = z.object({ apiKeyId: z.uuid() });

export const newApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: () => say("account.name") })
    .max(100, { error: () => say("account.name") }),
  /** The key only reads, whatever the role of the account. */
  readOnly: z.boolean().default(false),
});

/** A key just made: the only time its text is given. */
export const createdApiKeySchema = apiKeySchema.extend({ key: z.string() });

/**
 * What the browser needs to ask its authenticator, and the id of the challenge the API keeps for
 * the answer (it lasts a few minutes, and serves once).
 */
export const passkeyOptionsSchema = z.object({
  challengeId: z.string(),
  options: z.looseObject({ challenge: z.string() }),
});

export const newPasskeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: () => say("account.name") })
    .max(100, { error: () => say("account.name") }),
});

export const registerPasskeySchema = newPasskeySchema.extend({
  challengeId: z.string().min(1).max(100),
  response: webauthnResponseSchema,
});

export const passkeySignInSchema = z.object({
  challengeId: z.string().min(1).max(100),
  response: webauthnResponseSchema,
});

// GitHub (ADR 0039): whether the tool offers it, and the account linked to the one signed in.
export const githubStatusSchema = z.object({ enabled: z.boolean() });
export const githubAccountSchema = z.object({ login: z.string().nullable() });
export const GITHUB_INTENTS = ["signin", "link", "invite"] as const;
export const githubStartQuery = z.object({
  intent: z.enum(GITHUB_INTENTS),
  token: z.string().min(20).max(200).optional(),
});
export const githubCallbackQuery = z.object({
  code: z.string().min(1).max(500).optional(),
  state: z.string().min(1).max(200).optional(),
  error: z.string().max(200).optional(),
});
