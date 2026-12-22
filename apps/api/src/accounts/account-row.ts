import type { accountsTable } from "@repo/db";
import type { Account, Role } from "@repo/schemas";

import { NO_PASSWORD } from "#src/accounts/passwords";

/** Where the image of an account is read, with the version that makes caches let go of the old. */
export function avatarUrlOf(
  row: Pick<typeof accountsTable.$inferSelect, "id" | "avatarSource" | "avatarVersion">,
) {
  return row.avatarSource === null ? null : `/api/avatars/${row.id}?v=${row.avatarVersion}`;
}

/** What the API says of an account: never its hash, only whether it has a password. */
export function accountOf(row: typeof accountsTable.$inferSelect): Account {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as Role,
    avatarUrl: avatarUrlOf(row),
    hasPassword: row.passwordHash !== NO_PASSWORD,
  };
}
