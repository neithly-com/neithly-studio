import type { Db } from "@repo/db";
import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

/**
 * What a count cost: whether an index can serve the query, and how long the count took. `used`: an
 * index serves it. `none`: no index can, so the table is read whole. `unknown`: it could not be told.
 */
export const simulatedCost = z.strictObject({
  index: z.enum(["used", "none", "unknown"]),
  ms: z.number().min(0).max(3_600_000),
});
export type SimulatedCost = z.output<typeof simulatedCost>;

interface PlanNode {
  "Node Type"?: unknown;
  Plans?: unknown;
}

/** The kinds of node of a plan that read a table: how an index is told from a read of the whole table. */
function scans(node: PlanNode, found: string[] = []): string[] {
  const type = node["Node Type"];
  if (typeof type === "string" && /\bScan$/.test(type)) found.push(type);
  if (Array.isArray(node.Plans)) for (const inner of node.Plans) scans(inner as PlanNode, found);
  return found;
}

/** `index`: some table is read through an index. `table`: only whole-table reads. `none`: no scan at all. */
export function readsOf(plan: unknown): "index" | "table" | "none" {
  const root = Array.isArray(plan) ? (plan[0] as { Plan?: PlanNode } | undefined)?.Plan : undefined;
  if (!root) return "none";
  const found = scans(root);
  if (found.some((type) => /^(Bitmap )?Index( Only)? Scan$|^Bitmap Index Scan$/.test(type))) {
    return "index";
  }
  return found.some((type) => type === "Seq Scan") ? "table" : "none";
}

async function planOf(tx: Pick<Db, "execute">, query: SQL) {
  const { rows } = await tx.execute<{ "QUERY PLAN": unknown }>(sql`explain (format json) ${query}`);
  return readsOf(rows[0]?.["QUERY PLAN"]);
}

/**
 * Whether an index can serve `query`, told without running it: `explain` plans and executes nothing.
 * On a small table Postgres reads the whole table even where an index exists (cheaper for it), so a
 * plan with no index proves nothing; the query is planned again with whole-table reads turned off,
 * for this transaction only, and an index in that plan means one can serve it. A failure is `unknown`.
 */
export async function indexServes(db: Db, query: SQL): Promise<SimulatedCost["index"]> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`set transaction read only`);
      const asPlanned = await planOf(tx, query);
      if (asPlanned === "index") return "used";
      if (asPlanned === "none") return "unknown";
      await tx.execute(sql`set local enable_seqscan = off`);
      const forced = await planOf(tx, query);
      return forced === "index" ? "used" : forced === "table" ? "none" : "unknown";
    });
  } catch {
    return "unknown";
  }
}

/** Runs `count` and says what it cost: the time it took, and whether an index serves `query`. */
export async function withCost<T>(
  db: Db,
  query: SQL,
  count: () => Promise<T>,
): Promise<{ value: T; cost: SimulatedCost }> {
  const started = performance.now();
  const value = await count();
  const ms = Math.round((performance.now() - started) * 10) / 10;
  return { value, cost: { index: await indexServes(db, query), ms } };
}
