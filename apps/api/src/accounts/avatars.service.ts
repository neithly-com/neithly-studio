import { Inject, Injectable } from "@nestjs/common";
import { accountAvatarsTable, accountsTable, type Db, githubIdentitiesTable } from "@repo/db";
import { AVATAR_MAX_BYTES, type avatarSchema } from "@repo/schemas";
import { eq, sql } from "drizzle-orm";
import type { z } from "zod";

import { accountOf } from "#src/accounts/account-row";
import { DB } from "#src/database";
import { refuse } from "#src/refusals";

/** The first bytes of each kind of image: the declared type must be the real one. */
function looksLike(contentType: string, bytes: Buffer) {
  if (contentType === "image/png")
    return bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (contentType === "image/jpeg")
    return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  return (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  );
}

/** What an avatar is answered with: the bytes of an upload, or where GitHub keeps its own. */
export type AvatarAnswer =
  | { kind: "bytes"; contentType: string; data: Buffer }
  | { kind: "redirect"; url: string };

/**
 * The image of each account (ADR 0061): the one its owner uploaded, else the one of the GitHub
 * account linked to it, else none (the console draws the initials). The image goes in the
 * database, beside the accounts: one place to back up, nothing to mount in the image of the tool.
 */
@Injectable()
export class AvatarsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async set(accountId: string, body: z.output<typeof avatarSchema>) {
    const data = Buffer.from(body.data, "base64");
    if (data.length === 0 || data.length > AVATAR_MAX_BYTES || !looksLike(body.contentType, data)) {
      throw refuse.badRequest(
        "avatar_invalid",
        "This is not an image of 256 KB or less (PNG, JPEG or WebP)",
      );
    }
    return this.db.transaction(async (tx) => {
      await tx
        .insert(accountAvatarsTable)
        .values({ accountId, contentType: body.contentType, data })
        .onConflictDoUpdate({
          target: accountAvatarsTable.accountId,
          set: { contentType: body.contentType, data, updatedAt: sql`now()` },
        });
      const [row] = await tx
        .update(accountsTable)
        .set({ avatarSource: "upload", avatarVersion: sql`${accountsTable.avatarVersion} + 1` })
        .where(eq(accountsTable.id, accountId))
        .returning();
      return accountOf(row!);
    });
  }

  /** Back to GitHub's image if an account is linked, else to the initials. */
  async remove(accountId: string) {
    return this.db.transaction(async (tx) => {
      await tx.delete(accountAvatarsTable).where(eq(accountAvatarsTable.accountId, accountId));
      const [github] = await tx
        .select({ id: githubIdentitiesTable.id })
        .from(githubIdentitiesTable)
        .where(eq(githubIdentitiesTable.accountId, accountId));
      const [row] = await tx
        .update(accountsTable)
        .set({
          avatarSource: github ? "github" : null,
          avatarVersion: sql`${accountsTable.avatarVersion} + 1`,
        })
        .where(eq(accountsTable.id, accountId))
        .returning();
      return accountOf(row!);
    });
  }

  async read(accountId: string): Promise<AvatarAnswer | undefined> {
    const [account] = await this.db
      .select({ source: accountsTable.avatarSource })
      .from(accountsTable)
      .where(eq(accountsTable.id, accountId));
    if (account?.source === "upload") {
      const [image] = await this.db
        .select()
        .from(accountAvatarsTable)
        .where(eq(accountAvatarsTable.accountId, accountId));
      return image
        ? { kind: "bytes", contentType: image.contentType, data: image.data }
        : undefined;
    }
    if (account?.source === "github") {
      const [github] = await this.db
        .select({ githubId: githubIdentitiesTable.githubId })
        .from(githubIdentitiesTable)
        .where(eq(githubIdentitiesTable.accountId, accountId));
      // GitHub serves an avatar by the number of the account, with no key and no login.
      return github
        ? {
            kind: "redirect",
            url: `https://avatars.githubusercontent.com/u/${github.githubId}?s=128`,
          }
        : undefined;
    }
    return undefined;
  }
}
