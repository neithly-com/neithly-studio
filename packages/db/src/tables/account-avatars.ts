import { customType, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/**
 * The image an account uploaded (ADR 0061): a few tens of kilobytes, which the console shrinks
 * before it sends, kept beside the accounts so that no query of an account drags it along.
 */
export const accountAvatarsTable = snakeCase.table("account_avatars", {
  accountId: uuid()
    .primaryKey()
    .references(() => accountsTable.id, { onDelete: "cascade" }),
  contentType: text().notNull(),
  data: bytea().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
