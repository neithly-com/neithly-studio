// `node dist/reset-password.js <email>`: writes the path of a link that resets the password of
// this account. Started on the server by the supervisor's command of the same name (ADR 0061).
import { createDb, dbEnv } from "@repo/db";

import { resetLinkOf } from "#src/accounts/reset-link-of";

const email = process.argv[2];
const db = createDb(dbEnv().DATABASE_URL);
try {
  const link = email ? await resetLinkOf(db, email) : undefined;
  if (link?.found) {
    process.stdout.write(`/password-resets/${link.token}\n`);
  } else {
    process.stderr.write(`${link?.reason ?? "Give the email address of the account"}\n`);
    process.exitCode = 1;
  }
} finally {
  await db.$client.end();
}
