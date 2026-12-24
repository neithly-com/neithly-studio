import { randomUUIDv7 } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import {
  applicationsTable,
  accountsTable,
  type Db,
  deploymentsTable,
  environmentsTable,
  projectImagesTable,
  projectsTable,
  repositoriesTable,
} from "@repo/db";
import type { Deployed } from "@repo/environment-reader";
import {
  type AdminApp,
  type Application,
  type ApplicationType,
  type createProjectSchema,
  type Environment,
  FIXED_ENVIRONMENTS,
  freeSlug,
  type Project,
  PROJECT_IMAGE_MAX_BYTES,
  type ProjectImageKind,
  type projectImageSchema,
  type renameApplicationSchema,
  type renameProjectSchema,
  type saveEnvironmentSchema,
  sameProjectName,
  slugOf,
  servesAdmin,
} from "@repo/schemas";
import { and, asc, type Column, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";

import type { Reach } from "#src/accounts/project-access";
import { DB } from "#src/database";
import { isUniqueViolation } from "#src/postgres-errors";
import { applicationOf } from "#src/projects/applications.service";
import { DEV_BRANCH, DevService } from "#src/projects/dev/dev.service";
import { writeVariables } from "#src/projects/dev/stored-variables";
import {
  type EnvironmentKey,
  environmentKey,
  sealedKey,
  urlsOf,
} from "#src/projects/environments/environment-key";
import { KeyVault } from "#src/projects/repository/key-vault";
import { refuse } from "#src/refusals";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type DeploymentRow = typeof deploymentsTable.$inferSelect;

/** What a form says an environment deploys of an application. */
type DeploymentInput = { deployed: true; url: string; connected?: boolean } | { deployed: false };

/** The unique indexes, which drizzle-kit names: a 409 says which one refused. */
const PROJECT_SLUG = "projects_slug_index";
const ENVIRONMENT_NAME = "environments_project_id_name_index";
const APPLICATION_SLUG = "applications_project_id_slug_index";
const APPLICATION_NAME = "applications_project_id_name_index";

/** Another request took the identifier between the read and the write: so many tries at most. */
const SLUG_TRIES = 5;

/** A kept description is written again after this long even unchanged: « lue il y a » stays true. */
const PLAN_REFRESH = "5 minutes";

/** Where an environment comes in its project: Local, Dev, Staging, Production. */
const RANK = new Map<string, number>(
  FIXED_ENVIRONMENTS.map((environment, index) => [environment.slug, index]),
);
const rankOf = (environment: { slug: string }) => RANK.get(environment.slug) ?? RANK.size;

/**
 * Tries `write` with the identifier given, or with a free one the name gives, again with another
 * if a request took it meanwhile. One that was given and is taken is a 409.
 */
async function withSlug<T>(
  index: string,
  given: string | undefined,
  base: string,
  taken: () => Promise<string[]>,
  write: (slug: string) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    const slug = given ?? freeSlug(base, new Set(await taken()));
    try {
      return await write(slug);
    } catch (error) {
      if (!isUniqueViolation(error, index)) {
        throw error;
      }
      if (given !== undefined) {
        throw refuse.conflict("identifier_taken", `The identifier ${given} is taken`, {
          identifier: given,
        });
      }
      if (attempt >= SLUG_TRIES) {
        throw error;
      }
    }
  }
}

/**
 * Refuses a name another project has: the lists could not tell them apart. Not a unique index,
 * which the projects made before this rule, two of them of one name, would break; the lock makes
 * two requests made together check one after the other. A project keeps the name it has, even one
 * of those. The project that has the name is said only to who reaches it (ADR 0066).
 */
async function refuseTakenName(
  tx: Tx,
  name: string,
  { projectId, reach }: { projectId?: string; reach?: Reach } = {},
) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('project_name'))`);
  const named = await tx
    .select({ id: projectsTable.id, name: projectsTable.name, slug: projectsTable.slug })
    .from(projectsTable);
  const own = named.find((project) => project.id === projectId);
  if (own && sameProjectName(own.name, name)) {
    return;
  }
  const taken = named.find(
    (project) => project.id !== projectId && sameProjectName(project.name, name),
  );
  if (taken && reach && !reach.has(taken.id)) {
    throw refuse.conflict("project_name_unavailable", "This name is already taken");
  }
  if (taken) {
    throw refuse.conflict("project_name_taken", `A project is already called ${taken.name}`, {
      name: taken.name,
      slug: taken.slug,
    });
  }
}

/** The 409 of a name or an identifier a unique index of the project already has. */
function conflictOf(error: unknown, what: string) {
  if (isUniqueViolation(error, ENVIRONMENT_NAME)) {
    return refuse.conflict(
      "environment_name_taken",
      `The project has an environment named ${what}`,
      { name: what },
    );
  }
  if (isUniqueViolation(error, APPLICATION_SLUG)) {
    return refuse.conflict(
      "application_slug_taken",
      `The project has an application whose identifier is ${what}`,
      { slug: what },
    );
  }
  if (isUniqueViolation(error, APPLICATION_NAME)) {
    return refuse.conflict(
      "application_name_taken",
      `The project has an application named ${what}`,
      { name: what },
    );
  }
  return undefined;
}

/**
 * Dev names no address: the tool takes those of the executor. Local names no key: the browser
 * keeps it, and the platform never calls Local (ADR 0020).
 */
function noManualDeployment(
  environment: { deployedByTool: boolean; readByBrowser: boolean },
  deployments: DeploymentInput[],
  key: string | undefined,
) {
  if (
    environment.deployedByTool &&
    (key !== undefined || deployments.some((input) => input.deployed))
  ) {
    throw refuse.badRequest(
      "deployed_by_tool_takes_no_address",
      "An environment the tool deploys takes no address or key: the tool gives them",
    );
  }
  if (environment.readByBrowser && key !== undefined) {
    throw refuse.badRequest(
      "read_by_browser_takes_no_key",
      "An environment the browser reads takes no key: it stays in the browser",
    );
  }
}

/**
 * What a developer may not do by saving an environment (ADR 0039): lift its protection or move the
 * branch it protects, and in Production change an address, whether it is connected, or the key.
 */
function asksAnAdmin(
  before: { slug: string; protected: boolean; branch: string | null },
  rows: { applicationId: string; url: string; connected: boolean }[],
  body: z.output<typeof saveEnvironmentSchema>,
) {
  if (before.protected) {
    if (body.protected === false) return true;
    if (body.branch !== undefined && body.branch !== before.branch) return true;
  }
  if (before.slug !== "production") return false;
  if (body.key !== undefined) return true;
  const existing = new Map(rows.map((row) => [row.applicationId, row]));
  return body.deployments.some((input) => {
    const row = existing.get(input.application);
    if (!input.deployed) return row !== undefined;
    return row?.url !== input.url || row.connected !== (input.connected ?? true);
  });
}

/**
 * The type of an image by its first bytes, never by what the sender says: PNG, JPEG, GIF and WebP
 * each start with a signature.
 */
export function imageTypeOf(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  const head = bytes.subarray(0, 6).toString("latin1");
  if (head === "GIF87a" || head === "GIF89a") {
    return "image/gif";
  }
  if (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return undefined;
}

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(KeyVault) private readonly vault: KeyVault,
    @Inject(DevService) private readonly dev: DevService,
  ) {}

  /** The projects, with their applications and environments: all of them, or those of `ids`. */
  private async read(ids?: string[]): Promise<Project[]> {
    const of = (column: Column) => (ids === undefined ? undefined : inArray(column, ids));
    const [projects, applications, environments, deployments, images, openers] = await Promise.all([
      this.db
        .select()
        .from(projectsTable)
        .where(of(projectsTable.id))
        .orderBy(asc(projectsTable.name), asc(projectsTable.id)),
      this.db
        .select()
        .from(applicationsTable)
        .where(of(applicationsTable.projectId))
        .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id)),
      this.db
        .select()
        .from(environmentsTable)
        .where(of(environmentsTable.projectId))
        .orderBy(asc(environmentsTable.createdAt), asc(environmentsTable.id)),
      // In the order the applications were declared: an environment's address is its first one's.
      this.db
        .select({
          environmentId: deploymentsTable.environmentId,
          applicationId: deploymentsTable.applicationId,
          url: deploymentsTable.url,
          connected: deploymentsTable.connected,
          type: applicationsTable.type,
        })
        .from(deploymentsTable)
        .innerJoin(applicationsTable, eq(applicationsTable.id, deploymentsTable.applicationId))
        .where(of(deploymentsTable.projectId))
        .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id)),
      // Only when they were set: the bytes are read by the route of the image, never here.
      this.db
        .select({
          projectId: projectImagesTable.projectId,
          kind: projectImagesTable.kind,
          updatedAt: projectImagesTable.updatedAt,
        })
        .from(projectImagesTable)
        .where(of(projectImagesTable.projectId)),
      // The names of those who opened them last: the name alone, nothing else of an account.
      this.db
        .select({ projectId: projectsTable.id, id: accountsTable.id, name: accountsTable.name })
        .from(projectsTable)
        .innerJoin(accountsTable, eq(accountsTable.id, projectsTable.openedBy))
        .where(of(projectsTable.id)),
    ]);
    const openerOf = new Map(openers.map(({ projectId, id, name }) => [projectId, { id, name }]));
    const imagesOf = Map.groupBy(images, (row) => row.projectId);
    const imageAt = (id: string, kind: ProjectImageKind) =>
      imagesOf
        .get(id)
        ?.find((row) => row.kind === kind)
        ?.updatedAt.toISOString() ?? null;
    const applicationsOf = Map.groupBy(applications, (row) => row.projectId);
    const environmentsOf = Map.groupBy(environments, (row) => row.projectId);
    const deploymentsOf = Map.groupBy(deployments, (row) => row.environmentId);
    return projects.map((project) => ({
      id: project.id,
      slug: project.slug,
      name: project.name,
      icon: project.icon as Project["icon"],
      color: project.color as Project["color"],
      description: project.description,
      tags: project.tags,
      group: project.group,
      banner: project.banner as Project["banner"],
      bannerImageAt: imageAt(project.id, "banner"),
      iconImageAt: imageAt(project.id, "icon"),
      createdAt: project.createdAt.toISOString(),
      lastOpened: project.openedAt && {
        at: project.openedAt.toISOString(),
        by: openerOf.get(project.id) ?? null,
      },
      applications: (applicationsOf.get(project.id) ?? []).map(applicationOf),
      environments: (environmentsOf.get(project.id) ?? [])
        .toSorted((one, other) => rankOf(one) - rankOf(other))
        .map((row) => {
          const deployed = (deploymentsOf.get(row.id) ?? []).map((deployment) => ({
            applicationId: deployment.applicationId,
            url: deployment.url,
            connected: deployment.connected,
            // When the key of the environment was given, for an address it goes to (ADR 0022).
            keySetAt:
              servesAdmin(deployment) && row.adminKey && row.keyUrls.includes(deployment.url)
                ? (row.keySetAt?.toISOString() ?? null)
                : null,
          }));
          return {
            id: row.id,
            slug: row.slug,
            name: row.name,
            icon: row.icon as Environment["icon"],
            color: row.color as Environment["color"],
            branch: row.branch,
            protected: row.protected,
            deployedByTool: row.deployedByTool,
            readByBrowser: row.readByBrowser,
            createdAt: row.createdAt.toISOString(),
            deployments: deployed,
          };
        }),
    }));
  }

  private async project(projectId: string) {
    const [project] = await this.read([projectId]);
    if (!project) {
      throw refuse.notFound("no_such_project", "No such project");
    }
    return project;
  }

  private async environment(projectId: string, environmentId: string): Promise<Environment> {
    const environment = (await this.project(projectId)).environments.find(
      (item) => item.id === environmentId,
    );
    if (!environment) {
      throw refuse.notFound("no_such_environment", "No such environment in this project");
    }
    return environment;
  }

  /** The environment the tool deploys to try a branch (Dev) of a project. */
  async devEnvironmentId(projectId: string) {
    const dev = (await this.project(projectId)).environments.find((item) => item.deployedByTool);
    if (!dev) {
      throw refuse.notFound("no_dev_environment", "This project has no Dev environment");
    }
    return dev.id;
  }

  /** Those someone reaches (ADR 0066): all of them for an admin. */
  list(reach?: Reach): Promise<Project[]> {
    return this.read(reach && [...reach]);
  }

  /** Keeps who opened a project last; `by` is undefined while the tool has no account. */
  async recordOpened(projectId: string, by: string | undefined) {
    const updated = await this.db
      .update(projectsTable)
      .set({ openedAt: sql`now()`, openedBy: by ?? null })
      .where(eq(projectsTable.id, projectId))
      .returning({ id: projectsTable.id });
    if (updated.length === 0) throw refuse.notFound("no_such_project", "No such project");
  }

  /**
   * A project, with its applications if the form gives them, and its four environments. Dev
   * deploys once the project has its code: its repository is made after it.
   */
  async create(body: z.output<typeof createProjectSchema>): Promise<Project> {
    const id = await withSlug(
      PROJECT_SLUG,
      body.slug,
      slugOf(body.name, "project"),
      async () =>
        (await this.db.select({ slug: projectsTable.slug }).from(projectsTable)).map(
          (row) => row.slug,
        ),
      (slug) =>
        this.db.transaction(async (tx) => {
          await refuseTakenName(tx, body.name);
          const [project] = await tx
            .insert(projectsTable)
            .values({ slug, name: body.name, icon: body.icon ?? null, color: body.color ?? null })
            .returning({ id: projectsTable.id });
          if (body.applications && body.applications.length > 0) {
            await tx
              .insert(applicationsTable)
              .values(body.applications.map((item) => ({ projectId: project!.id, ...item })));
          }
          await tx
            .insert(environmentsTable)
            .values(
              FIXED_ENVIRONMENTS.map((environment) => ({ projectId: project!.id, ...environment })),
            );
          return project!.id;
        }),
    );
    return this.project(id);
  }

  /**
   * Its name, and what the form gives besides: its icon and colour (null takes them away), its
   * description, its tags and its group (null: none).
   */
  async rename(
    projectId: string,
    { name, icon, color, description, tags, group, banner }: z.output<typeof renameProjectSchema>,
    reach?: Reach,
  ): Promise<Project> {
    const renamed = await this.db.transaction(async (tx) => {
      await refuseTakenName(tx, name, { projectId, reach });
      return tx
        .update(projectsTable)
        .set({
          name,
          ...(icon === undefined ? {} : { icon }),
          ...(color === undefined ? {} : { color }),
          ...(description === undefined ? {} : { description }),
          ...(tags === undefined ? {} : { tags }),
          ...(group === undefined ? {} : { group }),
          ...(banner === undefined ? {} : { banner }),
        })
        .where(eq(projectsTable.id, projectId))
        .returning({ id: projectsTable.id });
    });
    if (renamed.length === 0) {
      throw refuse.notFound("no_such_project", "No such project");
    }
    return this.project(projectId);
  }

  /**
   * Sets the banner image or the icon image of a project, replacing the one it had. The type the
   * form names is checked against the bytes, and the size against the most the kind takes.
   */
  async setImage(
    projectId: string,
    kind: ProjectImageKind,
    { contentType, data }: z.output<typeof projectImageSchema>,
  ): Promise<Project> {
    const bytes = Buffer.from(data, "base64");
    if (bytes.length > PROJECT_IMAGE_MAX_BYTES[kind]) {
      throw refuse.badRequest(
        "image_too_large",
        `A ${kind} image takes ${PROJECT_IMAGE_MAX_BYTES[kind]} bytes at most`,
      );
    }
    if (imageTypeOf(bytes) !== contentType) {
      throw refuse.badRequest("not_the_image_it_says", "The file is not the image its type says");
    }
    const [exists] = await this.db
      .select({ id: projectsTable.id })
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId));
    if (exists === undefined) {
      throw refuse.notFound("no_such_project", "No such project");
    }
    const now = new Date();
    try {
      await this.db
        .insert(projectImagesTable)
        .values({ projectId, kind, contentType, data: bytes, updatedAt: now })
        .onConflictDoUpdate({
          target: [projectImagesTable.projectId, projectImagesTable.kind],
          set: { contentType, data: bytes, updatedAt: now },
        });
    } catch (error) {
      // The project was deleted since the check above: the foreign key says so, not a 500.
      if ((error as { cause?: { code?: string } }).cause?.code === "23503") {
        throw refuse.notFound("no_such_project", "No such project");
      }
      throw error;
    }
    return this.project(projectId);
  }

  /** The bytes of an image, with its type and when it was set. */
  async image(projectId: string, kind: ProjectImageKind) {
    const [row] = await this.db
      .select()
      .from(projectImagesTable)
      .where(and(eq(projectImagesTable.projectId, projectId), eq(projectImagesTable.kind, kind)));
    if (row === undefined) {
      throw refuse.notFound("no_such_image", "The project has no such image");
    }
    return row;
  }

  /** Takes an image away; the project, as it is then. */
  async removeImage(projectId: string, kind: ProjectImageKind): Promise<Project> {
    await this.db
      .delete(projectImagesTable)
      .where(and(eq(projectImagesTable.projectId, projectId), eq(projectImagesTable.kind, kind)));
    return this.project(projectId);
  }

  async remove(projectId: string) {
    const deleted = await this.db
      .delete(projectsTable)
      .where(eq(projectsTable.id, projectId))
      .returning({ id: projectsTable.id });
    if (deleted.length === 0) {
      throw refuse.notFound("no_such_project", "No such project");
    }
  }

  /** The project row, locked until the end of `tx`: writes that count its children wait. */
  private async lockProject(tx: Tx, projectId: string) {
    const [project] = await tx
      .select({ id: projectsTable.id })
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId))
      .for("update");
    if (!project) {
      throw refuse.notFound("no_such_project", "No such project");
    }
  }

  /** Its name, and its group when the body says one, or null to take it out of its group. */
  async renameApplication(
    projectId: string,
    applicationId: string,
    { name, group }: z.output<typeof renameApplicationSchema>,
  ): Promise<Application> {
    try {
      const [row] = await this.db
        .update(applicationsTable)
        .set({ name, ...(group === undefined ? {} : { group }) })
        .where(
          and(eq(applicationsTable.id, applicationId), eq(applicationsTable.projectId, projectId)),
        )
        .returning();
      if (!row) {
        throw refuse.notFound("no_such_application", "No such application in this project");
      }
      return applicationOf(row);
    } catch (error) {
      throw conflictOf(error, name) ?? error;
    }
  }

  /**
   * Its name, its look, its branch, and what it deploys of each application, all or none.
   * A key left out stays, at the same address only; an application no longer deployed is
   * forgotten, with its key. What it is (Local, Dev) stays as the project was made.
   */
  async saveEnvironment(
    projectId: string,
    environmentId: string,
    body: z.output<typeof saveEnvironmentSchema>,
    { isAdmin }: { isAdmin: boolean },
  ): Promise<Environment> {
    const where = and(
      eq(environmentsTable.id, environmentId),
      eq(environmentsTable.projectId, projectId),
    );
    const save = async (tx: Tx) => {
      const [environment] = await tx
        .update(environmentsTable)
        .set({
          name: body.name,
          ...(body.icon === undefined ? {} : { icon: body.icon }),
          ...(body.color === undefined ? {} : { color: body.color }),
          ...(body.branch === undefined ? {} : { branch: body.branch }),
          ...(body.protected === undefined ? {} : { protected: body.protected }),
        })
        .where(where)
        .returning();
      if (!environment) {
        throw refuse.notFound("no_such_environment", "No such environment in this project");
      }
      if (body.variables) await writeVariables(tx, this.vault, environmentId, body.variables);
      return environment;
    };
    try {
      const deploysDev = await this.db.transaction(async (tx) => {
        await this.lockProject(tx, projectId);
        const [before] = await tx
          .select({
            deployedByTool: environmentsTable.deployedByTool,
            readByBrowser: environmentsTable.readByBrowser,
            branch: environmentsTable.branch,
            slug: environmentsTable.slug,
            protected: environmentsTable.protected,
          })
          .from(environmentsTable)
          .where(where);
        if (!before) {
          throw refuse.notFound("no_such_environment", "No such environment in this project");
        }
        noManualDeployment(before, body.deployments, body.key);
        const { variables } = body;
        const givesVariables =
          variables !== undefined && variables.set.length + variables.remove.length > 0;
        if (givesVariables && !before.deployedByTool) {
          throw refuse.badRequest(
            "only_dev_takes_variables",
            "Only an environment the tool deploys takes variables",
          );
        }
        if (!isAdmin) {
          const rows = await tx
            .select()
            .from(deploymentsTable)
            .where(eq(deploymentsTable.environmentId, environmentId));
          if (asksAnAdmin(before, rows, body)) {
            throw refuse.forbidden("admin_only", "Only an admin may do this");
          }
        }
        // Dev deploys again when it runs another branch now: a new name, icon or protection
        // changes nothing of what it runs. Before the project has its code, it waits for it:
        // the repository, once made, deploys it on the branch saved here.
        if (
          before.deployedByTool &&
          (givesVariables ||
            (body.branch !== undefined &&
              (before.branch ?? DEV_BRANCH) !== (body.branch ?? DEV_BRANCH))) &&
          (await this.hasRepository(tx, projectId))
        ) {
          return true;
        }
        const environment = await save(tx);
        if (environment.deployedByTool) return false;
        const applications = await this.applicationsOf(tx, projectId);
        const inputs = covering(applications, body.deployments);
        // Read before the addresses change: a key from before the single key vouches only for
        // the address it was sealed for.
        const kept = environment.readByBrowser
          ? null
          : await environmentKey(tx, this.vault, environment.id);
        const existing = new Map(
          (
            await tx
              .select()
              .from(deploymentsTable)
              .where(eq(deploymentsTable.environmentId, environmentId))
          ).map((row) => [row.applicationId, row]),
        );
        for (const application of applications) {
          await this.deploy(
            tx,
            environment,
            application,
            inputs.get(application.id)!,
            existing.get(application.id),
          );
        }
        await this.saveKey(tx, environment, applications, inputs, body.key, kept);
        return false;
      });
      if (deploysDev) await this.dev.deployChanged(projectId, save);
    } catch (error) {
      throw conflictOf(error, body.name) ?? error;
    }
    return this.environment(projectId, environmentId);
  }

  private async hasRepository(tx: Tx, projectId: string) {
    const [repository] = await tx
      .select({ projectId: repositoriesTable.projectId })
      .from(repositoriesTable)
      .where(eq(repositoriesTable.projectId, projectId));
    return repository !== undefined;
  }

  private applicationsOf(tx: Tx, projectId: string) {
    return tx
      .select({ id: applicationsTable.id, type: applicationsTable.type })
      .from(applicationsTable)
      .where(eq(applicationsTable.projectId, projectId))
      .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id));
  }

  /**
   * Writes what an environment deploys of an application. An API needs its key, except at the
   * address its kept key was sealed for; a web app takes none.
   */
  private async deploy(
    tx: Tx,
    environment: { id: string; projectId: string; readByBrowser: boolean },
    application: { id: string; type: ApplicationType },
    input: DeploymentInput,
    existing: DeploymentRow | undefined,
  ) {
    if (!input.deployed) {
      if (existing) {
        await tx.delete(deploymentsTable).where(eq(deploymentsTable.id, existing.id));
      }
      return;
    }
    const id = existing?.id ?? randomUUIDv7();
    // The key is the environment's (saveKey). That of each deployment, from before the single
    // key, is left as it was: the environment's first use read it.
    const values = { url: input.url, connected: input.connected ?? true };
    if (existing) {
      await tx.update(deploymentsTable).set(values).where(eq(deploymentsTable.id, existing.id));
    } else {
      await tx.insert(deploymentsTable).values({
        id,
        projectId: environment.projectId,
        environmentId: environment.id,
        applicationId: application.id,
        ...values,
      });
    }
  }

  /**
   * The key the APIs of an environment share (ADR 0022), as its form saves it. A key given becomes
   * it, sealed for the addresses of its APIs. Without one, the kept key goes on to the addresses it
   * already went to, never to a new one: that needs the key again. Local keeps none, its key stays
   * in the browser.
   */
  private async saveKey(
    tx: Tx,
    environment: { id: string; readByBrowser: boolean },
    applications: { id: string; type: ApplicationType }[],
    inputs: Map<string, DeploymentInput>,
    given: string | undefined,
    kept: EnvironmentKey | null,
  ) {
    const where = eq(environmentsTable.id, environment.id);
    if (environment.readByBrowser) {
      // One kept from before it was Local is forgotten.
      await tx
        .update(environmentsTable)
        .set({ adminKey: null, keySetAt: null, keyUrls: [] })
        .where(where);
      return;
    }
    const urls: string[] = [];
    for (const application of applications) {
      const input = inputs.get(application.id)!;
      // One not connected is never called (ADR 0033): the key does not go to it.
      if (input.deployed && input.connected !== false && servesAdmin(application)) {
        urls.push(input.url);
      }
    }
    const key = given;
    if (key !== undefined) {
      await tx
        .update(environmentsTable)
        .set(sealedKey(this.vault, environment.id, key, urls, new Date()))
        .where(where);
      return;
    }
    const away = urls.filter((url) => !kept?.urls.includes(url));
    if (away.length > 0) {
      throw kept
        ? refuse.badRequest(
            "new_address_needs_key",
            "A new address needs the key again: a kept key never goes to another address",
          )
        : refuse.badRequest("api_needs_admin_key", "An API needs its ADMIN_API_KEY");
    }
    // Fewer addresses (an API no longer deployed, or one that left): sealed again for those left.
    if (kept && urlsOf(urls).join(" ") !== urlsOf(kept.urls).join(" ")) {
      await tx
        .update(environmentsTable)
        .set(sealedKey(this.vault, environment.id, kept.key, urls, kept.setAt))
        .where(where);
    }
  }

  /**
   * Refuses to write the data of a protected environment (403): in the tool, its rows are read
   * only, and change in Local and in the environments that are not protected. None is a 404.
   * `why` says what is refused, when it is more than a row.
   */
  async refuseProtected(
    {
      projectId,
      environmentId,
    }: {
      projectId: string;
      environmentId: string;
    },
    why = "This environment is protected: its data is read only here, and changes in Local and in the environments that are not protected",
  ) {
    const [environment] = await this.db
      .select({ protected: environmentsTable.protected })
      .from(environmentsTable)
      .where(
        and(eq(environmentsTable.id, environmentId), eq(environmentsTable.projectId, projectId)),
      );
    if (!environment) {
      throw refuse.notFound("no_such_environment", "No such environment in this project");
    }
    if (environment.protected) {
      throw refuse.forbidden("environment_protected", why);
    }
  }

  async deployed({
    projectId,
    environmentId,
  }: {
    projectId: string;
    environmentId: string;
  }): Promise<Deployed[]> {
    const [environment] = await this.db
      .select({
        id: environmentsTable.id,
        deployedByTool: environmentsTable.deployedByTool,
        readByBrowser: environmentsTable.readByBrowser,
      })
      .from(environmentsTable)
      .where(
        and(eq(environmentsTable.id, environmentId), eq(environmentsTable.projectId, projectId)),
      );
    if (!environment) {
      throw refuse.notFound("no_such_environment", "No such environment in this project");
    }
    if (environment.readByBrowser) {
      throw refuse.conflict(
        "read_by_browser",
        "This environment is read by the browser, on the machine of its developer: the platform never calls it",
      );
    }
    // Its kept description is read only when an application fails to give its own.
    const rows = await this.db
      .select({
        id: deploymentsTable.id,
        applicationId: deploymentsTable.applicationId,
        url: deploymentsTable.url,
        slug: applicationsTable.slug,
        name: applicationsTable.name,
        type: applicationsTable.type,
      })
      .from(deploymentsTable)
      .innerJoin(applicationsTable, eq(applicationsTable.id, deploymentsTable.applicationId))
      // One not connected is deployed where the tool does not reach (ADR 0033): no request of
      // the admin API goes to it, so no reader, health or relay ever sees it.
      .where(
        and(
          eq(deploymentsTable.environmentId, environment.id),
          eq(deploymentsTable.connected, true),
        ),
      )
      .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id));
    return rows.map((row) => ({
      deploymentId: row.id,
      applicationId: row.applicationId,
      slug: row.slug,
      name: row.name,
      type: row.type,
      url: row.url,
      ...(environment.deployedByTool ? { dev: true } : {}),
      target: () => this.open(environment.id, row.url, environment.deployedByTool),
      kept: () => this.keptPlan(row.id),
    }));
  }

  /**
   * The last description a deployment gave, with when it was read: none before a first one.
   * keepPlan writes the two together.
   */
  private async keptPlan(deploymentId: string) {
    const [row] = await this.db
      .select({ plan: deploymentsTable.plan, readAt: deploymentsTable.planReadAt })
      .from(deploymentsTable)
      .where(eq(deploymentsTable.id, deploymentId));
    return row?.plan && row.readAt ? { plan: row.plan as AdminApp, readAt: row.readAt } : null;
  }

  /**
   * The admin API at `url`, with the key of its environment opened. The key goes only to an
   * address it was sealed for; one that does not open (its row was changed outside the platform)
   * is never sent: it fails, as an error of the platform.
   */
  private async open(environmentId: string, url: string, dev = false) {
    const kept = await environmentKey(this.db, this.vault, environmentId);
    if (!kept) {
      throw refuse.notFound("no_key_kept", "No key is kept for this API");
    }
    // An address the platform did not seal the key for: the row changed outside it.
    if (!kept.urls.includes(url)) {
      throw new Error(
        `The key of environment ${environmentId} does not go to ${url}: give it again`,
      );
    }
    return { url, key: kept.key, ...(dev ? { dev: true } : {}) };
  }

  /**
   * Keeps the last description an app gave, when it changed or was kept long ago. Only while the
   * deployment is still at the address it was read from: a read that left before the address
   * changed never writes over what the new address says.
   */
  async keepPlan(deploymentId: string, url: string, plan: AdminApp) {
    const json = JSON.stringify(plan);
    await this.db
      .update(deploymentsTable)
      .set({ plan, planReadAt: sql`now()` })
      .where(
        and(
          eq(deploymentsTable.id, deploymentId),
          eq(deploymentsTable.url, url),
          sql`(${deploymentsTable.plan} is distinct from ${json}::jsonb
            or ${deploymentsTable.planReadAt} is null
            or ${deploymentsTable.planReadAt} < now() - ${PLAN_REFRESH}::interval)`,
        ),
      );
  }

  /**
   * The key the platform keeps for an application of an environment, opened to test the address
   * the form shows: at the address it was sealed for only, else a 400 and nothing is sent.
   */
  async keptKey(
    {
      projectId,
      environmentId,
      applicationId,
    }: Record<"projectId" | "environmentId" | "applicationId", string>,
    url: string,
  ) {
    const [row] = await this.db
      .select({ id: deploymentsTable.id })
      .from(deploymentsTable)
      .where(
        and(
          eq(deploymentsTable.projectId, projectId),
          eq(deploymentsTable.environmentId, environmentId),
          eq(deploymentsTable.applicationId, applicationId),
        ),
      );
    const kept = row ? await environmentKey(this.db, this.vault, environmentId) : null;
    if (!kept) {
      throw refuse.badRequest(
        "no_key_here",
        "The platform keeps no key for this application here: give it",
      );
    }
    if (!kept.urls.includes(url)) {
      throw refuse.badRequest(
        "kept_key_elsewhere",
        "The kept key goes to its own addresses only: give the key for this one",
      );
    }
    return kept.key;
  }
}

/**
 * What the form says of each application, by id: every application of the project once, as the
 * form knew them. An application added or removed meanwhile makes it out of date: a 409.
 */
function covering<Input extends { application: string }>(
  applications: { id: string }[],
  inputs: Input[],
): Map<string, Input> {
  const byApplication = new Map(inputs.map((input) => [input.application, input]));
  if (
    byApplication.size !== applications.length ||
    applications.some((application) => !byApplication.has(application.id))
  ) {
    throw refuse.conflict(
      "form_out_of_date",
      "The form is out of date: the applications of the project changed meanwhile",
    );
  }
  return byApplication;
}
