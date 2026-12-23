import { Inject, Injectable } from "@nestjs/common";
import { applicationsTable, type Db, environmentsTable } from "@repo/db";
import { generatedBytes } from "@repo/extensions/apply";
import { ExtensionStore } from "@repo/extensions/store";
import { type DevVariables, isToolVariable } from "@repo/schemas";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { DB } from "#src/database";
import { DEV_BRANCH } from "#src/projects/dev/dev.service";
import { storedVariables } from "#src/projects/dev/stored-variables";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { KeyVault } from "#src/projects/repository/key-vault";
import { refuse } from "#src/refusals";

/** The tool's own variables that the card shows: the others are its plumbing. */
const SHOWN_TOOL_VARIABLES = ["API_KEY", "DATABASE_URL"];

const lockSchema = z.object({
  extensions: z.record(
    z.string(),
    z.object({
      id: z.string().optional(),
      env: z.array(
        z.object({
          name: z.string(),
          secret: z.boolean(),
          generate: z.number().optional(),
        }),
      ),
    }),
  ),
});

/**
 * The variables of Dev (ADR 0082): those the code of its APIs expects, and those it was given.
 * Never a value, in either direction of this read.
 */
@Injectable()
export class DevVariablesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(KeyVault) private readonly vault: KeyVault,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(EnvironmentVariablesService)
    private readonly expected: EnvironmentVariablesService,
    @Inject(ExtensionStore) private readonly extensions: ExtensionStore,
  ) {}

  async read(projectId: string, environmentId: string): Promise<DevVariables> {
    const [environment] = await this.db
      .select({
        branch: environmentsTable.branch,
        deployedByTool: environmentsTable.deployedByTool,
      })
      .from(environmentsTable)
      .where(
        and(eq(environmentsTable.id, environmentId), eq(environmentsTable.projectId, projectId)),
      );
    if (!environment) {
      throw refuse.notFound("no_such_environment", "No such environment in this project");
    }
    if (!environment.deployedByTool) {
      throw refuse.notFound("not_deployed_by_tool", "The tool does not deploy this environment");
    }
    const branch = environment.branch ?? DEV_BRANCH;
    const given = await storedVariables(this.db, this.vault, environmentId);
    const apis = await this.db
      .select({ slug: applicationsTable.slug })
      .from(applicationsTable)
      .where(
        and(
          eq(applicationsTable.projectId, projectId),
          eq(applicationsTable.type, "api"),
          isNull(applicationsTable.missingSince),
        ),
      )
      .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id));
    const code = await this.code(
      projectId,
      branch,
      apis.map((api) => api.slug),
    );
    const names = new Set([...code.expected, ...Object.keys(given), "DATABASE_URL"]);
    const variables = await Promise.all(
      [...names]
        .filter((name) => !isToolVariable(name) || SHOWN_TOOL_VARIABLES.includes(name))
        .map(async (name) => {
          const tool = isToolVariable(name) || code.generated.has(name);
          return {
            name,
            source: tool ? ("tool" as const) : ("user" as const),
            defined: tool || name in given,
            readBy: tool
              ? { workflows: [], places: 0 }
              : await this.readBy(projectId, branch, name, code.workflows),
          };
        }),
    );
    // What is left to give first, then the given ones, then the tool's own.
    const rank = (item: (typeof variables)[number]) =>
      item.source === "tool" ? 2 : item.defined ? 1 : 0;
    return {
      variables: variables.toSorted(
        (one, other) => rank(one) - rank(other) || one.name.localeCompare(other.name),
      ),
    };
  }

  /**
   * What the branch of Dev says: the variables its APIs expect, those the tool generates for its
   * modules, and the workflow of each file. Nothing before the project has its code.
   */
  private async code(projectId: string, branch: string, slugs: string[]) {
    try {
      const [expected, lock, index] = await Promise.all([
        Promise.all(slugs.map((slug) => this.expected.declared(projectId, branch, slug))),
        this.expected.lockText(projectId, branch),
        this.executor.index(projectId, branch),
      ]);
      const workflows = new Map<string, string>();
      for (const element of index.elements) {
        if (element.kind !== "workflow") continue;
        const name = element.name ?? element.slug;
        if (name !== undefined) workflows.set(element.path, name);
      }
      return { expected: expected.flat(), generated: this.generated(lock), workflows };
    } catch (error) {
      if (error instanceof ExecutorError && error.statusCode === 404) {
        return { expected: [], generated: new Set<string>(), workflows: new Map<string, string>() };
      }
      throw error;
    }
  }

  /** The secrets of the modules that the executor makes for Dev. */
  private generated(lock: string | null) {
    let parsed: z.output<typeof lockSchema>;
    try {
      parsed = lockSchema.parse(JSON.parse(lock ?? ""));
    } catch {
      return new Set<string>();
    }
    const { extensions } = this.extensions.read();
    return new Set(
      Object.values(parsed.extensions).flatMap((locked) => {
        const manifest = extensions.find(({ extension }) => extension.id === locked.id)?.extension;
        return locked.env
          .filter(
            ({ name, secret, generate }) =>
              secret && (generate ?? (manifest && generatedBytes(manifest, name))) !== undefined,
          )
          .map(({ name }) => name);
      }),
    );
  }

  /** The lines of the code that name a variable, and the workflows among their files. */
  private async readBy(
    projectId: string,
    branch: string,
    name: string,
    workflows: Map<string, string>,
  ) {
    try {
      const found = await this.executor.search(projectId, {
        branch,
        query: name,
        caseSensitive: true,
        wholeWord: true,
        regex: false,
        drafts: [],
      });
      const files = found.files.filter(({ path }) => /^(apps|packages)\/.+\.[cm]?tsx?$/.test(path));
      return {
        workflows: [...new Set(files.flatMap(({ path }) => workflows.get(path) ?? []))],
        places: files.reduce((total, { lines }) => total + lines.length, 0),
      };
    } catch (error) {
      if (error instanceof ExecutorError && error.statusCode === 404) {
        return { workflows: [], places: 0 };
      }
      throw error;
    }
  }
}
