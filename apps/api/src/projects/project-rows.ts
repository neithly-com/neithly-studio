import { applicationsTable, type Db, environmentsTable, projectsTable } from "@repo/db";
import { servesAdmin } from "@repo/schemas";
import { and, asc, eq, isNull } from "drizzle-orm";

import { refuse } from "#src/refusals";

// What several services read of a project: one query each, so that they cannot drift apart.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * The project row, locked until the end of `tx`, so that writes that count its children wait:
 * whether it is there still.
 */
export async function holdProject(tx: Tx, projectId: string) {
  const locked = await tx
    .select({ id: projectsTable.id })
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId))
    .for("update");
  return locked.length > 0;
}

/** As {@link holdProject}, refusing a project that is not there. */
export async function lockProject(tx: Tx, projectId: string) {
  if (!(await holdProject(tx, projectId))) {
    throw refuse.notFound("no_such_project", "No such project");
  }
}

/** The APIs the project declares and still has a folder for, the first one first. */
export async function apisOf(db: Db | Tx, projectId: string) {
  const applications = await db
    .select({
      id: applicationsTable.id,
      slug: applicationsTable.slug,
      name: applicationsTable.name,
      type: applicationsTable.type,
    })
    .from(applicationsTable)
    .where(and(eq(applicationsTable.projectId, projectId), isNull(applicationsTable.missingSince)))
    .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id));
  return applications.filter(servesAdmin).map(({ id, slug, name }) => ({ id, slug, name }));
}

/** One environment of a project, by its row: 404 for one that is not there. */
export async function environmentOf(db: Db, projectId: string, environmentId: string) {
  const [environment] = await db
    .select()
    .from(environmentsTable)
    .where(
      and(eq(environmentsTable.id, environmentId), eq(environmentsTable.projectId, projectId)),
    );
  if (!environment) {
    throw refuse.notFound("no_such_environment", "No such environment in this project");
  }
  return environment;
}

/** The environment that is Dev: 404 for one the tool does not deploy. */
export async function devEnvironmentOf(db: Db, projectId: string, environmentId: string) {
  const environment = await environmentOf(db, projectId, environmentId);
  if (!environment.deployedByTool) {
    throw refuse.notFound("not_deployed_by_tool", "The tool does not deploy this environment");
  }
  return environment;
}
