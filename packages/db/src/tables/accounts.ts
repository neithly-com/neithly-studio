import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * A person who signs in to the tool (ADR 0039). The first one is made while there is none;
 * then, every route of the API asks a session of one.
 */
export const accountsTable = snakeCase.table(
  "accounts",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lowercase, as the API writes it: two spellings of one address are one account. */
    email: text().notNull(),
    name: text().notNull(),
    /** scrypt, with its salt and cost: `scrypt$N$r$p$salt$hash`, in base64url. */
    passwordHash: text().notNull(),
    /** `admin`, `developer` or `reader`; the first account is an admin. */
    role: text().notNull().default("admin"),
    /** Set by an admin (ADR 0061): the account signs in nowhere until it is cleared. */
    disabledAt: timestamp({ withTimezone: true }),
    /** Whose image shows for it: `upload` (a table of its own), `github`, or none (initials). */
    avatarSource: text(),
    /** Counted up at each change, so that the address of the image changes and caches let go. */
    avatarVersion: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex().on(table.email)],
);

/**
 * A signed-in browser: the cookie holds a random token, the table only its SHA-256, so that a
 * copy of the database opens no session.
 */
export const sessionsTable = snakeCase.table(
  "sessions",
  {
    /** The SHA-256 of the token, in hexadecimal. */
    id: text().primaryKey(),
    accountId: uuid()
      .notNull()
      .references(() => accountsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    /** The browser that opened it, as it called itself, to tell one's devices apart (ADR 0061). */
    userAgent: text(),
    /** Written at most once a minute, as for the API keys. */
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index().on(table.accountId)],
);

/**
 * A passkey of an account (ADR 0039): the public key of a device or a manager of passwords, with
 * which its owner signs in without a password. The private key never leaves the device.
 */
export const passkeysTable = snakeCase.table(
  "passkeys",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    accountId: uuid()
      .notNull()
      .references(() => accountsTable.id, { onDelete: "cascade" }),
    /** What the authenticator calls the credential, in base64url: how a sign-in finds the row. */
    credentialId: text().notNull().unique(),
    /** The COSE public key, in base64url. */
    publicKey: text().notNull(),
    /** How many times the authenticator says it signed: one that goes back is a copy. */
    counter: bigint({ mode: "number" }).notNull().default(0),
    /** `usb`, `internal`, … as the browser reported them, to offer the right one at sign-in. */
    transports: text().array(),
    /** The name the person gave it, to tell it from their others. */
    name: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index().on(table.accountId)],
);

/**
 * The GitHub account an account signs in with (ADR 0039): linked by its owner from the
 * preferences, or by accepting an invitation with GitHub, never by a guess from an email address.
 */
export const githubIdentitiesTable = snakeCase.table("github_identities", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  /** One GitHub account for one account, and the other way round. */
  accountId: uuid()
    .notNull()
    .unique()
    .references(() => accountsTable.id, { onDelete: "cascade" }),
  /** GitHub's own number: a login can be renamed, and reused by someone else. */
  githubId: bigint({ mode: "number" }).notNull().unique(),
  /** The login at the last sign-in, to show which GitHub account is linked. */
  login: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * An API key of an account (ADR 0051): what an assistant or a script sends in place of a session.
 * The key is shown once, when it is made; the table keeps its SHA-256, so that a copy of the
 * database opens nothing, and the first characters, to tell the keys of an account apart. A key
 * has the rights of its account, or only reads. Revoking one deletes its row.
 */
export const apiKeysTable = snakeCase.table(
  "api_keys",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    accountId: uuid()
      .notNull()
      .references(() => accountsTable.id, { onDelete: "cascade" }),
    /** What the person called it, to tell it from their others. */
    name: text().notNull(),
    /** The SHA-256 of the key, in hexadecimal. */
    keyHash: text().notNull().unique(),
    /** The first characters of the key, shown beside its name. */
    prefix: text().notNull(),
    /** It reads, whatever the role of its account. */
    readOnly: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index().on(table.accountId)],
);
