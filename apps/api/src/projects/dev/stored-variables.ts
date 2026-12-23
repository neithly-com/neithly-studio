import { type Db, environmentVariablesTable } from "@repo/db";
import { MAX_USER_VARIABLES, type saveEnvironmentSchema } from "@repo/schemas";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";

import type { Binding, KeyVault } from "#src/projects/repository/key-vault";
import { refuse } from "#src/refusals";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

type Change = NonNullable<z.output<typeof saveEnvironmentSchema>["variables"]>;

/** What a sealed value is bound to: copied to another name or environment, it does not open. */
function variableBinding(environmentId: string, name: string): Binding {
  return { deploymentId: `variable/${environmentId}/${name}`, url: "" };
}

/**
 * The values given to the Dev of an environment, opened, by name. One that no longer opens (another
 * ENVIRONMENT_KEYS_SECRET) is left out, as if it was never given: the card asks for it again.
 */
export async function storedVariables(db: Db | Tx, vault: KeyVault, environmentId: string) {
  const rows = await db
    .select({ name: environmentVariablesTable.name, value: environmentVariablesTable.value })
    .from(environmentVariablesTable)
    .where(eq(environmentVariablesTable.environmentId, environmentId));
  const values: Record<string, string> = {};
  for (const { name, value } of rows) {
    try {
      values[name] = vault.open(value, variableBinding(environmentId, name));
    } catch {
      // Sealed with another secret: given again from the card.
    }
  }
  return values;
}

/** The names given, whether or not their value still opens. */
export async function storedNames(db: Db | Tx, environmentId: string) {
  const rows = await db
    .select({ name: environmentVariablesTable.name })
    .from(environmentVariablesTable)
    .where(eq(environmentVariablesTable.environmentId, environmentId));
  return rows.map((row) => row.name);
}

/** Takes back the variables removed, then writes those given, sealed. */
export async function writeVariables(
  tx: Tx,
  vault: KeyVault,
  environmentId: string,
  { set, remove }: Change,
) {
  const table = environmentVariablesTable;
  if (remove.length > 0) {
    await tx
      .delete(table)
      .where(and(eq(table.environmentId, environmentId), inArray(table.name, remove)));
  }
  for (const { name, value } of set) {
    const sealed = vault.seal(value, variableBinding(environmentId, name));
    await tx
      .insert(table)
      .values({ environmentId, name, value: sealed })
      .onConflictDoUpdate({
        target: [table.environmentId, table.name],
        set: { value: sealed, setAt: sql`now()` },
      });
  }
  const kept = await tx.$count(table, eq(table.environmentId, environmentId));
  if (kept > MAX_USER_VARIABLES) {
    throw refuse.badRequest("too_many_variables", `At most ${MAX_USER_VARIABLES} variables`, {
      max: MAX_USER_VARIABLES,
    });
  }
}
