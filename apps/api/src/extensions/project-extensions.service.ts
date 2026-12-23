import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { extensionCalls, readFile as readElements, withTypedNodeCalls } from "@repo/element-index";
import {
  type InstallResult,
  type LockedExtension,
  LOCK_FILES,
  lockSource,
  planInstall,
  planOverrides,
  planRemove,
  pluggedHooks,
  readLock,
  SDK_FOLDER,
} from "@repo/extensions/apply";
import type { Extension } from "@repo/extensions/extension";
import { permissionProblems } from "@repo/extensions/permissions";
import { planKey, planSchema, problemsOfPlan } from "@repo/extensions/plan";
import {
  ExtensionStore,
  type InstalledExtension,
  readExtensionFile,
  readPlan,
} from "@repo/extensions/store";
import type {
  AddExtension,
  ExtensionPreview,
  ExtensionRemoval,
  ProjectExtensions,
  RemoveProjectExtension,
  SetRouteOverrides,
} from "@repo/schemas";

import { GitHub } from "#src/extensions/github";
import { sdkFiles } from "#src/extensions/sdk-files";
import { ApplicationsService } from "#src/projects/applications.service";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { PLATFORM_AUTHOR, RepositoryService } from "#src/projects/repository/repository.service";
import { refuse } from "#src/refusals";

/** Why a module cannot be added: the API says it as `problem`, with the list of reasons. */
export class ExtensionNotAdded extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({ statusCode: 409, problem: "extension_not_added", message, problems });
  }
}

/** Why a module cannot be removed: the API says it as `problem`, with the list of reasons. */
export class ExtensionNotRemoved extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({ statusCode: 409, problem: "extension_not_removed", message, problems });
  }
}

/** Why routes of a module cannot be overridden so. */
export class RoutesNotChanged extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({ statusCode: 409, problem: "routes_not_changed", message, problems });
  }
}

const isMissing = (error: unknown) =>
  error instanceof ExecutorError && error.problem === "not_found";

/** The name of the branch a module is added on: free in the repository. */
const BRANCH_PREFIX = "ext/";

/**
 * The modules of the projects (ADR 0051): what adding one to applications writes, shown first,
 * then committed on a branch of its own that the person merges from the editor. The tool never
 * runs the code of the extension: it applies its plan.
 */
@Injectable()
export class ProjectExtensionsService {
  constructor(
    @Inject(ExtensionStore) private readonly store: ExtensionStore,
    @Inject(ApplicationsService) private readonly applications: ApplicationsService,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(GitHub) private readonly github: GitHub,
  ) {}

  /** The files of versions installed before, by commit: an archive is read once. */
  private readonly releases = new Map<string, Promise<Map<string, string>>>();

  /** The modules installed on a branch of a project, from its lock file. */
  async list(projectId: string, branch: string): Promise<ProjectExtensions> {
    const lock = await this.lockOf(projectId, branch);
    return {
      branch,
      extensions: Object.entries(lock.extensions).map(([slug, locked]) => ({
        slug,
        id: locked.id,
        version: locked.version,
        apps: locked.apps,
        settings: locked.settings,
        tables: locked.tables.map((table) => table.name),
        routes: locked.routes.map(({ method, path }) => ({ method, path })),
        providers: locked.providers.map(({ kind, name }) => ({ kind, name })),
        overrides: locked.overrides,
      })),
    };
  }

  /** The branches of a project whose lock file holds the module `key`: those that need it (E6). */
  async branchesWith(projectId: string, key: string) {
    const { branches } = await this.executor.describeWorkspace(projectId);
    const found: string[] = [];
    for (const branch of branches) {
      if (key in (await this.lockOf(projectId, branch.name)).extensions) found.push(branch.name);
    }
    return found;
  }

  /** What adding the module of `slug` would write, and why it could not. */
  async preview(projectId: string, slug: string, body: AddExtension): Promise<ExtensionPreview> {
    const { result, settings, key, plan, previous, conflicts } = await this.work(
      projectId,
      slug,
      body,
    );
    const before = new Set(
      result.changes.filter((change) => change.content !== null).map((change) => change.path),
    );
    const existing = await this.existingOf(projectId, body.branch, [...before]);
    return {
      plan: key,
      settings,
      installed: previous?.version ?? null,
      conflicts,
      files: result.changes.map((change) => ({
        path: change.path,
        change:
          change.content === null ? "removed" : existing.has(change.path) ? "changed" : "added",
      })),
      // As they will be named: the person may have renamed them.
      tables:
        result.tables.length > 0
          ? result.tables.map((table) => table.name)
          : plan.operations.flatMap((each) => (each.op === "table" ? [each.name] : [])),
      renamable: result.tables,
      routes: plan.operations.flatMap((each) =>
        each.op === "route" ? [{ method: each.method, path: each.path }] : [],
      ),
      env: plan.operations.flatMap((each) =>
        each.op === "env" ? [{ name: each.name, secret: each.secret ?? false }] : [],
      ),
      providers: plan.operations.flatMap((each) =>
        each.op === "provider" ? [{ kind: each.kind, name: each.name }] : [],
      ),
      hooks: pluggedHooks(result.lock, slug).map(({ at, before, after }) => ({
        at,
        before: before.map((key) => this.nameOf(key)),
        after: after.map((key) => this.nameOf(key)),
      })),
      dependencies: plan.operations.flatMap((each) =>
        each.op === "dependency" ? Object.keys(each.catalog) : [],
      ),
      problems: result.problems,
      warnings: result.warnings,
    };
  }

  /** The name of an extension of a project: its key when the instance no longer has it. */
  private nameOf(key: string) {
    return this.store.find(key)?.extension.name ?? key;
  }

  /** Adds the module of `slug` on a new branch from `body.branch`, to merge from the editor. */
  async add(projectId: string, slug: string, body: AddExtension) {
    const { result, installed, previous } = await this.work(projectId, slug, body);
    if (result.problems.length > 0) {
      throw new ExtensionNotAdded(`${installed.extension.name} cannot be added`, result.problems);
    }
    if (result.changes.length === 0) {
      throw new ExtensionNotAdded(
        `${installed.extension.name} ${installed.extension.version} is already on ${body.branch}: nothing to change`,
        ["The branch has this version with these settings already"],
      );
    }
    const name = await this.freeBranch(projectId, `${BRANCH_PREFIX}${slug}`);
    const created = await this.repositories.createBranch(projectId, { name, from: body.branch });
    const committed = await this.repositories.commit(projectId, {
      branch: created.name,
      parent: created.head,
      message:
        previous === undefined
          ? `feat: add the extension ${installed.extension.id} ${installed.extension.version}`
          : `feat: update the extension ${installed.extension.id} to ${installed.extension.version}`,
      author: PLATFORM_AUTHOR,
      changes: result.changes,
    });
    return { branch: committed.branch, commit: committed.commit };
  }

  /** What removing the module of `slug` from a branch would write. */
  async previewRemoval(
    projectId: string,
    slug: string,
    body: RemoveProjectExtension,
  ): Promise<ExtensionRemoval> {
    const result = await this.removal(projectId, slug, body);
    const existing = await this.existingOf(
      projectId,
      body.branch,
      result.changes.filter((change) => change.content !== null).map((change) => change.path),
    );
    return {
      files: result.changes.map((change) => ({
        path: change.path,
        change:
          change.content === null ? "removed" : existing.has(change.path) ? "changed" : "added",
      })),
      tables: result.tables,
      problems: result.problems,
      warnings: [...result.warnings, ...(await this.callsLeft(projectId, body.branch, slug))],
    };
  }

  /** Removes the module of `slug` on a new branch from `body.branch`, to merge from the editor. */
  async remove(projectId: string, slug: string, body: RemoveProjectExtension) {
    // Its rows go with the next migration: the name typed again says it was meant.
    if (body.deleteTables && body.confirm !== slug) {
      throw new ExtensionNotRemoved(`Type ${slug} to delete its tables`, [
        `confirm is not ${slug}`,
      ]);
    }
    const result = await this.removal(projectId, slug, body);
    if (result.problems.length > 0) {
      throw new ExtensionNotRemoved(`${slug} cannot be removed`, result.problems);
    }
    const name = await this.freeBranch(projectId, `${BRANCH_PREFIX}${slug}-removal`);
    const created = await this.repositories.createBranch(projectId, { name, from: body.branch });
    const committed = await this.repositories.commit(projectId, {
      branch: created.name,
      parent: created.head,
      message: body.deleteTables
        ? `feat: remove the extension ${slug} and its tables`
        : `feat: remove the extension ${slug}, keeping its tables`,
      author: PLATFORM_AUTHOR,
      changes: await this.formatted(projectId, body.branch, result.changes),
    });
    return { branch: committed.branch, commit: committed.commit };
  }

  /**
   * Changes the path, access or rate limit of routes of a module on a branch of its own: the lock
   * file and the lists of its apps, never its files.
   */
  async setOverrides(projectId: string, slug: string, body: SetRouteOverrides) {
    const project = await this.projectFiles(projectId, body.branch, slug, []);
    const result = planOverrides({
      slug,
      overrides: body.overrides,
      projectFile: (path) => project.get(path),
      sdkFiles: sdkFiles(),
    });
    if (result.problems.length > 0) {
      throw new RoutesNotChanged(`The routes of ${slug} cannot change so`, result.problems);
    }
    const name = await this.freeBranch(projectId, `${BRANCH_PREFIX}${slug}-routes`);
    const created = await this.repositories.createBranch(projectId, { name, from: body.branch });
    const committed = await this.repositories.commit(projectId, {
      branch: created.name,
      parent: created.head,
      message: `feat: change the routes of the extension ${slug}`,
      author: PLATFORM_AUTHOR,
      changes: await this.formatted(projectId, body.branch, result.changes),
    });
    return { branch: committed.branch, commit: committed.commit };
  }

  /**
   * The code of the applications that still calls the module of `slug`: it stays after the
   * removal, and the branch no longer type checks.
   */
  private async callsLeft(projectId: string, branch: string, slug: string) {
    const lock = await this.lockOf(projectId, branch);
    const apps = lock.extensions[slug]?.apps ?? [];
    const lists = await Promise.all(
      apps.map(async (app) => {
        const path = `apps/${app}/src/extensions.ts`;
        return { path, text: (await this.read(projectId, branch, path)) ?? "" };
      }),
    );
    // What names its nodes: each object the list of an app gives it, and the calls by their name.
    const objects = lists.flatMap(({ path, text }) =>
      (readElements(path, text).nodeFunctions ?? [])
        .filter((each) => each.extension === slug)
        .map((each) => `${each.object}.`),
    );
    const searches = await Promise.all(
      [...new Set([...objects, "runExtensionNode("])].map((query) =>
        this.executor.search(projectId, {
          branch,
          query,
          caseSensitive: true,
          wholeWord: false,
          regex: false,
          drafts: [],
        }),
      ),
    );
    const callers = new Set(
      searches
        .flatMap(({ files }) => files.map((file) => file.path))
        .filter((path) => apps.some((app) => path.startsWith(`apps/${app}/src/`)))
        .filter((path) => path.endsWith(".ts") && !path.endsWith("/src/extensions.ts")),
    );
    const files = await Promise.all(
      [...callers].toSorted().map(async (path) => ({
        path,
        text: (await this.read(projectId, branch, path)) ?? "",
      })),
    );
    const left = extensionCalls([...lists, ...files], slug).map(
      ({ path, method, call }) =>
        `${path}${method === undefined ? "" : `, step ${method},`} still calls ${call}: it fails without the extension`,
    );
    return searches.some((search) => search.timedOut || search.truncated)
      ? [...left, "some calls may not be listed: the search of the project was cut short"]
      : left;
  }

  private async removal(projectId: string, slug: string, body: RemoveProjectExtension) {
    const project = await this.projectFiles(projectId, body.branch, slug, []);
    return planRemove({
      slug,
      deleteTables: body.deleteTables,
      projectFile: (path) => project.get(path),
      sdkFiles: sdkFiles(),
    });
  }

  /**
   * The changes as the project's formatter leaves them: the tool writes its files in one line where
   * it can, and the project's `format:check` must pass on the branch as it is merged. A file oxfmt
   * refuses is written as it is.
   */
  private async formatted(
    projectId: string,
    branch: string,
    changes: { path: string; content: string | null }[],
  ) {
    return Promise.all(
      changes.map(async (change) => {
        if (change.content === null || !/\.(ts|json)$/.test(change.path)) return change;
        try {
          const { content } = await this.repositories.format(projectId, {
            branch,
            path: change.path,
            content: change.content,
          });
          return { ...change, content };
        } catch {
          return change;
        }
      }),
    );
  }

  /** `name`, or the first of `name-2`, `name-3`… that the repository does not have. */
  private async freeBranch(projectId: string, name: string) {
    const { branches } = await this.executor.describeWorkspace(projectId);
    const taken = new Set(branches.map((branch) => branch.name));
    let free = name;
    for (let next = 2; taken.has(free); next++) free = `${name}-${next}`;
    return free;
  }

  private async work(projectId: string, slug: string, body: AddExtension) {
    const installed = this.store.find(slug);
    if (!installed)
      throw refuse.notFound("no_such_extension", `No extension ${slug} in this instance`, { slug });
    const { extension } = installed;
    const settings = planSettingsOf(extension, body.settings);
    const key = planKey(settings);
    const raw = readPlan(installed, key);
    if (raw === undefined) {
      throw new ExtensionNotAdded(`${extension.name} has no plan for ${key}`, [
        `plans/${key}.json is not in the extension`,
      ]);
    }
    const read = planSchema.safeParse(raw);
    if (!read.success) {
      throw new ExtensionNotAdded(`The plan ${key} of ${extension.name} is not valid`, [
        read.error.message,
      ]);
    }
    const plan = read.data;
    // What the plan does is what the manifest announced: the person read the permissions (E7).
    const planProblems = [
      ...problemsOfPlan(plan, extension.slug),
      ...permissionProblems(plan, extension, `plans/${key}.json`),
    ];
    if (planProblems.length > 0) {
      throw new ExtensionNotAdded(
        `The plan ${key} of ${extension.name} is not valid`,
        planProblems,
      );
    }
    const apps = await this.appsOf(projectId, body.apps);
    const project = await this.projectFiles(
      projectId,
      body.branch,
      slug,
      apps.map((app) => app.folder),
    );
    const previous = readLock(lockSource((path) => project.get(path))).extensions[slug];
    const base = previous ? await this.baseOf(installed, previous) : undefined;
    const result: InstallResult = planInstall({
      extension,
      plan,
      settings,
      apps,
      source: sourceOf(installed),
      extensionFile: (path) => readExtensionFile(installed, path),
      projectFile: (path) => project.get(path),
      sdkFiles: sdkFiles(),
      baseFile: base && ((path) => base(path)),
      renames: body.tables,
    });
    // Both the person and the new version changed these: merged as git does, in conflict markers
    // where they touch the same lines, to solve in the editor before the branch is merged.
    const conflicts: string[] = [];
    for (const merge of result.merges) {
      const merged = await this.executor.mergeTexts(projectId, merge);
      if (merged.conflicts > 0) conflicts.push(merge.path);
      const change = result.changes.find((each) => each.path === merge.path);
      if (change) change.content = merged.content;
    }
    if (result.problems.length === 0) {
      result.changes.push(
        ...(await this.typedCalls(projectId, body.branch, slug, result, project)),
      );
    }
    if (result.problems.length === 0) {
      // What the install writes that the branch has already: listed as a change and committed as
      // an empty commit otherwise (E4).
      result.changes = await this.changed(projectId, body.branch, result.changes);
    }
    return { result, settings, key, plan, installed, previous, conflicts };
  }

  /** The changes that make a difference to `branch`: the content as the editor formats it. */
  private async changed(
    projectId: string,
    branch: string,
    changes: { path: string; content: string | null }[],
  ) {
    const formatted = await this.formatted(projectId, branch, changes);
    const current = await Promise.all(
      formatted.map((change) => this.read(projectId, branch, change.path)),
    );
    return formatted.filter((change, index) => (change.content ?? undefined) !== current[index]);
  }

  /**
   * The workflows and the functions of the applications of the module whose calls
   * `runExtensionNode("…", "…", …)` become `BasicAuth.hashPassword(…)`, which the install writes in
   * their `src/extensions.ts` (ADR 0068).
   */
  private async typedCalls(
    projectId: string,
    branch: string,
    slug: string,
    { changes, lock, warnings }: InstallResult,
    project: ReadonlyMap<string, string>,
  ) {
    const apps = lock.extensions[slug]?.apps ?? [];
    const nodes = Object.entries(lock.extensions)
      .filter(([, locked]) => locked.apps.some((app) => apps.includes(app)))
      .flatMap(([key, locked]) => locked.nodes.map((node) => `packages/${key}/${node.file}`));
    if (nodes.length === 0) return [];
    const found = await this.executor.search(projectId, {
      branch,
      query: "runExtensionNode(",
      caseSensitive: true,
      wholeWord: false,
      regex: false,
      drafts: [],
    });
    // They still run: a search cut short keeps no one from adding the extension. `partial` is not
    // said: a large image is enough for it, and would warn of nothing on every change.
    if (found.timedOut || found.truncated) {
      warnings.push(
        "some calls of runExtensionNode may keep that form: the search of the project was cut short",
      );
    }
    const callers = found.files
      .map((file) => file.path)
      .filter((path) => apps.some((app) => path.startsWith(`apps/${app}/`)))
      .filter((path) => /\.(workflow|function)\.ts$/.test(path));
    if (callers.length === 0) return [];
    const written = new Map(changes.map((change) => [change.path, change.content]));
    const files = await Promise.all(
      [...apps.map((app) => `apps/${app}/src/extensions.ts`), ...nodes, ...callers].map(
        async (path) => ({
          path,
          text:
            written.get(path) ??
            project.get(path) ??
            (await this.read(projectId, branch, path)) ??
            "",
        }),
      ),
    );
    return withTypedNodeCalls(files).map(({ path, text }) => ({ path, content: text }));
  }

  /**
   * The files of the version installed on the branch, the base of the merges: those of the
   * instance when it is the same commit, else read again from its release. Undefined when GitHub
   * cannot give them: the update then replaces the files, and says which.
   */
  private async baseOf(installed: InstalledExtension, previous: LockedExtension) {
    if (previous.source.commit === installed.source.commit) {
      return (path: string) => readExtensionFile(installed, path);
    }
    const { repository, commit, folder } = previous.source;
    let files = this.releases.get(commit);
    if (!files) {
      files = this.downloadRelease(repository, commit, folder, previous.files);
      this.releases.set(commit, files);
      // A few versions at most: an instance updates one extension at a time.
      if (this.releases.size > 8) this.releases.delete(this.releases.keys().next().value!);
    }
    try {
      const read = await files;
      return (path: string) => read.get(path);
    } catch {
      this.releases.delete(commit);
      return undefined;
    }
  }

  private async downloadRelease(
    repository: string,
    commit: string,
    folder: string,
    paths: readonly string[],
  ) {
    const temporary = await mkdtemp(join(tmpdir(), "extension-base-"));
    try {
      const root = await this.github.download(repository, commit, temporary);
      const files = new Map<string, string>();
      const top = resolve(root, folder);
      for (const path of paths) {
        // The lock file is the project's, anyone's to write: a path out of the folder reads nothing.
        const file = resolve(top, path);
        if (relative(root, top).startsWith("..") || relative(top, file).startsWith("..")) continue;
        try {
          files.set(path, await readFile(file, "utf8"));
        } catch {
          // A file the release lacks has no base: the update replaces it.
        }
      }
      return files;
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }

  /** The applications asked, by folder, with the kind of each. */
  private async appsOf(projectId: string, folders: readonly string[]) {
    const read = await this.applications.read(projectId);
    return folders.map((folder) => {
      const application = read.applications.find((each) => each.slug === folder);
      return { folder, kind: (application && read.kinds[application.id]) ?? "unknown" };
    });
  }

  /** The files of the project the install reads, those absent left out. */
  private async projectFiles(projectId: string, branch: string, slug: string, apps: string[]) {
    const lock = await this.lockOf(projectId, branch);
    const folders = new Set([...apps, ...(lock.extensions[slug]?.apps ?? [])]);
    const paths = [
      ...LOCK_FILES,
      "pnpm-workspace.yaml",
      "packages/db/src/schema.ts",
      "packages/db/src/extensions.ts",
      "packages/db/package.json",
      `packages/${slug}/package.json`,
      `packages/${slug}/tsconfig.json`,
      ...sdkFiles().map((file) => `${SDK_FOLDER}/${file.path}`),
      ...(lock.extensions[slug]?.files ?? []).map((file) => `packages/${slug}/${file}`),
      ...[...folders].flatMap((folder) =>
        [
          "package.json",
          ".env.example",
          "src/app.module.ts",
          "src/database.ts",
          "src/extensions.ts",
        ].map((file) => `apps/${folder}/${file}`),
      ),
    ];
    const files = new Map<string, string>();
    await Promise.all(
      paths.map(async (path) => {
        const content = await this.read(projectId, branch, path);
        if (content !== undefined) files.set(path, content);
      }),
    );
    return files;
  }

  /** Which of `paths` the branch has. */
  private async existingOf(projectId: string, branch: string, paths: string[]) {
    const { files } = await this.executor.status(projectId, { branch, paths });
    return new Set(files.filter((file) => file.sha !== null).map((file) => file.path));
  }

  private async lockOf(projectId: string, branch: string) {
    const files = new Map<string, string | undefined>();
    for (const path of LOCK_FILES.slice(0, 2)) {
      files.set(path, await this.read(projectId, branch, path));
      if (files.get(path) !== undefined) break;
    }
    return readLock(lockSource((path) => files.get(path)));
  }

  private async read(projectId: string, branch: string, path: string) {
    try {
      return (await this.executor.file(projectId, branch, path)).content ?? undefined;
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  }
}

/** The values of the settings that pick a plan: those given, else their defaults. */
export function planSettingsOf(extension: Extension, given: Record<string, boolean | string>) {
  const settings: Record<string, boolean | string> = {};
  for (const [name, setting] of Object.entries(extension.settings ?? {})) {
    if (setting.type === "boolean") {
      const value = given[name];
      settings[name] = typeof value === "boolean" ? value : (setting.default ?? false);
    } else if (setting.type === "choice") {
      const value = given[name];
      settings[name] =
        typeof value === "string" && setting.options.includes(value)
          ? value
          : (setting.default ?? setting.options[0]!);
    }
  }
  return settings;
}

const sourceOf = (installed: InstalledExtension) => ({
  repository: installed.source.repository,
  folder: installed.source.folder,
  commit: installed.source.commit,
});
