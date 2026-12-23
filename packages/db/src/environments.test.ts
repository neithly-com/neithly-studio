import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb } from "./client";
import { dbEnv } from "./env";
import { environmentsTable, projectsTable } from "./schema";

const db = createDb(dbEnv().DATABASE_URL);
let projectId = "";

beforeAll(async () => {
  const [project] = await db
    .insert(projectsTable)
    .values({ slug: `shared-dev-${process.pid}`, name: "Shared Dev" })
    .returning({ id: projectsTable.id });
  projectId = project!.id;
});

afterAll(async () => {
  // The environments go with their project.
  await db.execute(sql`delete from projects where id = ${projectId}`);
  await db.$client.end();
});

function environment(slug: string, kind: "dev" | "local" | "other") {
  return {
    projectId,
    slug,
    name: slug,
    deployedByTool: kind === "dev",
    readByBrowser: kind === "local",
  };
}

describe("one Dev and one Local per project (ADR 0034)", () => {
  it("accepts one Dev and one Local, and as many other environments as wanted", async () => {
    await db.insert(environmentsTable).values(environment("dev", "dev"));
    await db.insert(environmentsTable).values(environment("local", "local"));
    await db.insert(environmentsTable).values(environment("staging", "other"));
    await db.insert(environmentsTable).values(environment("production", "other"));
    const rows = await db.select().from(environmentsTable);
    expect(rows.filter((row) => row.projectId === projectId)).toHaveLength(4);
  });

  it("refuses a second Dev for the project, which everyone shares", async () => {
    await expect(
      db.insert(environmentsTable).values(environment("dev-2", "dev")),
    ).rejects.toMatchObject({ cause: { constraint: "environments_deployed_by_tool_index" } });
  });

  it("refuses a second Local row: each person's own Local is in their browser, not here", async () => {
    await expect(
      db.insert(environmentsTable).values(environment("local-2", "local")),
    ).rejects.toMatchObject({ cause: { constraint: "environments_read_by_browser_index" } });
  });

  it("refuses an environment that is both Dev and Local", async () => {
    await expect(
      db.insert(environmentsTable).values({ ...environment("both", "dev"), readByBrowser: true }),
    ).rejects.toMatchObject({ cause: { constraint: "environments_deployed_or_read_check" } });
  });
});
