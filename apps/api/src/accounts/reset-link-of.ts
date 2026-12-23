import { accountsTable, type Db } from "@repo/db";
import { eq } from "drizzle-orm";

import { makeResetLink } from "#src/accounts/reset-link";

/**
 * The reset link of an address, asked on the server: for the only admin who lost their password,
 * whom no one else can help from People (ADR 0061). The password stays until the link is used.
 */
export async function resetLinkOf(db: Db, email: string) {
  const address = email.trim().toLowerCase();
  const [row] = await db.select().from(accountsTable).where(eq(accountsTable.email, address));
  if (!row) return { found: false as const, reason: `No account has the address ${address}` };
  if (row.disabledAt) {
    return { found: false as const, reason: `The account ${address} is disabled` };
  }
  return { found: true as const, ...(await makeResetLink(db, row.id)) };
}
