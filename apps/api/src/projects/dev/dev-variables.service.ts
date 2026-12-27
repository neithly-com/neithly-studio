import { Inject, Injectable, Logger } from "@nestjs/common";
import { type Db } from "@repo/db";
import { generatedBytes } from "@repo/extensions/apply";
import { ExtensionStore } from "@repo/extensions/store";
import { type DevVariables, isToolVariable } from "@repo/schemas";
import { z } from "zod";

import { DB } from "#src/database";
import { messageOf } from "#src/projects/background";
import { DEV_BRANCH } from "#src/projects/dev/dev.service";
import { storedNames, storedVariables } from "#src/projects/dev/stored-variables";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import { apisOf, devEnvironmentOf } from "#src/projects/project-rows";
import { ExecutorClient, isMissing } from "#src/projects/repository/executor-client";
import { KeyVault } from "#src/projects/repository/key-vault";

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
 * The variables of Dev (ADR 0084): those the code of its APIs expects, and those it was given.
 * Never a value, in either direction of this read.
 */
@Injectable()
export class DevVariablesService {
  private readonly logger = new Logger(DevVariablesService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(KeyVault) private readonly vault: KeyVault,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(EnvironmentVariablesService)
    private readonly expected: EnvironmentVariablesService,
    @Inject(ExtensionStore) private readonly extensions: ExtensionStore,
  ) {}

  async read(projectId: string, environmentId: string): Promise<DevVariables> {
    const environment = await devEnvironmentOf(this.db, projectId, environmentId);
    const branch = environment.branch ?? DEV_BRANCH;
    const given = await storedVariables(this.db, this.vault, environmentId);
    const stored = await storedNames(this.db, environmentId);
    const apis = await apisOf(this.db, projectId);
    const code = await this.code(
      projectId,
      branch,
      apis.map((api) => api.slug),
    );
    const names = new Set([...code.expected, ...stored, "DATABASE_URL"]);
    const shown = [...names].filter(
      (name) => !isToolVariable(name) || SHOWN_TOOL_VARIABLES.includes(name),
    );
    const isTool = (name: string) => isToolVariable(name) || code.generated.has(name);
    const readers = await this.readers(
      projectId,
      branch,
      shown.filter((name) => !isTool(name)),
      code.workflows,
    );
    const variables = shown.map((name) => ({
      name,
      source: isTool(name) ? ("tool" as const) : ("user" as const),
      defined: isTool(name) || name in given,
      stored: stored.includes(name),
      readBy: readers.get(name) ?? { workflows: [], places: 0 },
    }));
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
      if (isMissing(error)) {
        return { expected: [], generated: new Set<string>(), workflows: new Map<string, string>() };
      }
      throw error;
    }
  }

  /** The secrets of the modules that the executor makes for Dev. */
  private generated(lock: string | null) {
    if (lock === null) return new Set<string>();
    let parsed: z.output<typeof lockSchema>;
    try {
      parsed = lockSchema.parse(JSON.parse(lock));
    } catch (error) {
      this.logger.warn(`The lock of the extensions is not read: ${messageOf(error)}`);
      return new Set<string>();
    }
    const { extensions } = this.extensions.read();
    return new Set(
      Object.values(parsed.extensions).flatMap((locked) => {
        const manifest = extensions.find(({ extension }) => extension.id === locked.id)?.extension;
        return locked.env
          .filter(({ name, secret, generate }) => {
            // As the executor makes them: a secret of 16 to 128 bytes.
            const bytes = generate ?? (manifest && generatedBytes(manifest, name));
            return secret && bytes !== undefined && bytes >= 16 && bytes <= 128;
          })
          .map(({ name }) => name);
      }),
    );
  }

  /**
   * For each name, the lines of the code that name it and the workflows among their files. One
   * search for many names: each search of the executor reads the whole branch.
   */
  private async readers(
    projectId: string,
    branch: string,
    names: string[],
    workflows: Map<string, string>,
  ) {
    const found = new Map(names.map((name) => [name, { workflows: new Set<string>(), places: 0 }]));
    try {
      // A name holds letters, digits and `_` only: nothing to escape in the expression.
      for (const query of queriesOf(names)) {
        const { files } = await this.executor.search(projectId, {
          branch,
          query,
          caseSensitive: true,
          wholeWord: true,
          regex: true,
          drafts: [],
        });
        for (const { path, lines } of files) {
          if (!/^(apps|packages)\//.test(path) || NOT_CODE.test(path)) continue;
          for (const { text, ranges } of lines) {
            for (const name of new Set(ranges.map(({ from, to }) => text.slice(from, to)))) {
              const reader = found.get(name);
              if (!reader) continue;
              reader.places += 1;
              const workflow = workflows.get(path);
              if (workflow !== undefined) reader.workflows.add(workflow);
            }
          }
        }
      }
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    return new Map(
      [...found].map(([name, reader]) => [
        name,
        { workflows: [...reader.workflows], places: reader.places },
      ]),
    );
  }
}

/** The files of a project that say a name without reading it: examples, data, documents. */
const NOT_CODE = /(^|\/)\.env|\.(json|md|mdx|txt|ya?ml|toml|lock|snap)$/;

/** The names joined as alternatives, in as few searches as a query of the executor holds. */
function queriesOf(names: string[]) {
  const queries: string[] = [];
  for (const name of names) {
    const last = queries.at(-1);
    if (last !== undefined && last.length + name.length < 200) {
      queries[queries.length - 1] = `${last}|${name}`;
    } else {
      queries.push(name);
    }
  }
  return queries;
}
