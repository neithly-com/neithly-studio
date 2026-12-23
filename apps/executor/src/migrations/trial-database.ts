import { randomBytes } from "node:crypto";

import pg from "pg";

// A database of its own for the tests of the trial and of the fixes: not `DevBackends.scratch`,
// whose databases the tests of the replay count (« leaves no database or role behind »), which
// run at the same time in another file.

const DATABASE_URL = process.env.DEV_DATABASE_URL;

/** Works in a new empty database of the Postgres of Dev, which is dropped once it ends. */
export async function inTrialDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  if (!DATABASE_URL) {
    throw new Error("These tests need DEV_DATABASE_URL: run pnpm bootstrap, which names it");
  }
  const name = `trial_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: DATABASE_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(DATABASE_URL);
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  try {
    await client.connect();
    return await work(client);
  } finally {
    await client.end().catch(() => {});
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  }
}

/** The address of the database the client works in, to open another connection to it. */
export const addressOf = (client: pg.Client) => {
  const { host, port, user, password, database } = (
    client as pg.Client & { connectionParameters: pg.ConnectionConfig }
  ).connectionParameters;
  return { host, port, user, password, database };
};
