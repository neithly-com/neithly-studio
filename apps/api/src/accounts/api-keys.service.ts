import { createHash, randomBytes } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, apiKeysTable, type Db } from "@repo/db";
import type { Account, ApiKey, newApiKeySchema, Role } from "@repo/schemas";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import { accountOf } from "#src/accounts/account-row";
import { SecurityLog } from "#src/accounts/security-log";
import { DB } from "#src/database";

/** What every key starts with: a secret scanner knows it, and a person can tell it from a password. */
export const API_KEY_PREFIX = "nsk_";
/** The keys made before the rename to Neithly Studio keep working. */
const OLD_API_KEY_PREFIX = "nck_";

/** The characters of a key shown beside its name. */
const SHOWN = API_KEY_PREFIX.length + 6;

/** What the table keeps of a key: its SHA-256, so that a copy of the table opens nothing. */
const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

function toKey(row: typeof apiKeysTable.$inferSelect): ApiKey {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    readOnly: row.readOnly,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

/** The account a key opens, and that it came by a key: it may not make keys or reach the admin. */
export type KeyAccount = Account & { viaKey: true };

/**
 * The API keys of the accounts (ADR 0051): for an assistant or a script, which sign in no browser.
 * A key has the rights of its account, or only reads.
 */
@Injectable()
export class ApiKeysService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  async list(account: Account) {
    const rows = await this.db
      .select()
      .from(apiKeysTable)
      .where(eq(apiKeysTable.accountId, account.id))
      .orderBy(apiKeysTable.createdAt);
    return rows.map(toKey);
  }

  /** A new key: its text is returned here and never again. */
  async create(account: Account, body: z.output<typeof newApiKeySchema>) {
    const key = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
    const [row] = await this.db
      .insert(apiKeysTable)
      .values({
        accountId: account.id,
        name: body.name,
        keyHash: hashOf(key),
        prefix: key.slice(0, SHOWN),
        readOnly: body.readOnly,
      })
      .returning();
    // A key works with no password: it leaves a line, with its name and never its text (D4).
    await this.log.note({
      accountId: account.id,
      email: account.email,
      kind: "api_key_created",
      detail: body.name,
    });
    return { ...toKey(row!), key };
  }

  /** Whether a key of the account was revoked: a key of another account is not found. */
  async revoke(account: Account, id: string) {
    const rows = await this.db
      .delete(apiKeysTable)
      .where(and(eq(apiKeysTable.id, id), eq(apiKeysTable.accountId, account.id)))
      .returning({ id: apiKeysTable.id, name: apiKeysTable.name });
    if (rows.length > 0) {
      await this.log.note({
        accountId: account.id,
        email: account.email,
        kind: "api_key_deleted",
        detail: rows[0]!.name,
      });
    }
    return rows.length > 0;
  }

  /**
   * The account a key opens, read at each request so that a revoked key stops at once. A key that
   * only reads gives a reader, whatever the role of its account.
   */
  async accountOf(key: string): Promise<KeyAccount | undefined> {
    if (![API_KEY_PREFIX, OLD_API_KEY_PREFIX].some((prefix) => key.startsWith(prefix)))
      return undefined;
    const [row] = await this.db
      .select({ key: apiKeysTable, account: accountsTable })
      .from(apiKeysTable)
      .innerJoin(accountsTable, eq(accountsTable.id, apiKeysTable.accountId))
      .where(and(eq(apiKeysTable.keyHash, hashOf(key)), isNull(accountsTable.disabledAt)));
    if (!row) return undefined;
    // The date of the last use, at the minute: a busy assistant does not write at each call.
    await this.db
      .update(apiKeysTable)
      .set({ lastUsedAt: sql`now()` })
      .where(
        and(
          eq(apiKeysTable.id, row.key.id),
          sql`(${apiKeysTable.lastUsedAt} is null or ${apiKeysTable.lastUsedAt} < now() - interval '1 minute')`,
        ),
      );
    return {
      ...accountOf(row.account),
      role: row.key.readOnly ? "reader" : (row.account.role as Role),
      viaKey: true,
    };
  }
}
