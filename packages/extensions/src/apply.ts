import { z } from "zod";

import type { Extension } from "./extension";
import { nodeFunction, nodeName, nodesObject } from "./node-names";
import { type Plan, planKey } from "./plan";
import { columnsOf, renameTable, type TableColumn, type TableRename, tableNameOf } from "./tables";

/**
 * What installing an extension writes in a project (ADR 0051), worked out from its plan and the
 * files of the project, without writing anything: the API commits the changes in a branch, the
 * console shows them first. Browser-safe and pure, so that both see the same thing.
 *
 * The extension writes only in its own package, `packages/<slug>` (`@repo/<slug>`). What links the
 * rest of the project to it the tool writes itself, from the lock file `neithly-studio.extensions.json`:
 *
 * - `apps/<app>/src/extensions.ts`, the list of the extensions of an application, and once the
 *   import of `ExtensionsModule` in its `app.module.ts`;
 * - `packages/db/src/extensions.ts`, the tables of the extensions, and once its export from
 *   `schema.ts`;
 * - the dependencies of the packages, the catalog, the variables of `.env.example`.
 */

export const LOCK_FILE = "neithly-studio.extensions.json";
/** The name of the lock before the rename: read, and replaced at the next change. */
export const OLD_LOCK_FILE = "nocode.extensions.json";
/** The script of a generated project that reads the lock, which a project keeps as it was made. */
const BOOTSTRAP = "scripts/bootstrap.ts";

/** The files of a project `saveLock` needs, beside the lock itself. */
export const LOCK_FILES = [LOCK_FILE, OLD_LOCK_FILE, BOOTSTRAP];

/** The text of the lock of a project, under either of its names. */
export const lockText = (projectFile: (path: string) => string | undefined) =>
  projectFile(LOCK_FILE) ?? projectFile(OLD_LOCK_FILE);
/** Where the tables of a module removed without its data are kept, by slug. */
export const KEPT_FOLDER = "packages/db/src/kept";
/** Where the runtime of the extensions lives in a project: the tool's, written again on each change. */
export const SDK_FOLDER = "packages/extension-sdk";

const routeOverride = z.object({
  path: z.string().startsWith("/").optional(),
  access: z
    .union([z.enum(["public", "key", "user"]), z.object({ role: z.string().min(1) })])
    .optional(),
  rateLimit: z
    .object({ requests: z.int().positive(), seconds: z.int().positive() })
    .nullable()
    .optional(),
});
export type LockedOverride = z.infer<typeof routeOverride>;

const lockedExtension = z.object({
  id: z.string(),
  version: z.string(),
  settings: z.record(z.string(), z.union([z.boolean(), z.string()])),
  /** The key of the plan applied. */
  plan: z.string(),
  apps: z.array(z.string()),
  source: z.object({ repository: z.string(), folder: z.string(), commit: z.string() }),
  /** The files of its package, as the plan copied them: what a removal takes away. */
  files: z.array(z.string()),
  tables: z.array(z.object({ name: z.string(), file: z.string() })),
  /** `generate`: the random bytes of a secret the project generates where the tool runs it. */
  env: z.array(z.object({ name: z.string(), secret: z.boolean(), generate: z.int().optional() })),
  routes: z.array(z.object({ method: z.string(), path: z.string(), file: z.string() })),
  providers: z.array(z.object({ kind: z.string(), name: z.string(), file: z.string() })),
  nodes: z.array(z.object({ file: z.string(), category: z.string() })),
  /** What the person changed on its routes, by `METHOD /path`: kept through its updates. */
  overrides: z.record(z.string(), routeOverride),
});
export type LockedExtension = z.infer<typeof lockedExtension>;

export const lockSchema = z.object({
  version: z.literal(1),
  extensions: z.record(z.string(), lockedExtension),
  /**
   * The tables of modules removed without their data (ADR 0051), by slug: their declarations live
   * on in `packages/db/src/kept/<slug>/`, so the next migration drops nothing. Added again, the
   * module takes them back.
   */
  kept: z
    .record(
      z.string(),
      z.object({ tables: z.array(z.object({ name: z.string(), file: z.string() })) }),
    )
    .optional(),
});
export type Lock = z.infer<typeof lockSchema>;

export const emptyLock = (): Lock => ({ version: 1, extensions: {} });

/** The lock file of a project, empty when it has none. */
export function readLock(text: string | undefined): Lock {
  return text === undefined ? emptyLock() : lockSchema.parse(JSON.parse(text));
}

export type Change = { path: string; content: string | null };

/** An application of the project the extension is added to: its folder in `apps/` and its kind. */
export type TargetApp = { folder: string; kind: string };

/** The files of the runtime package of the tool, by their path in it. */
export type SdkFiles = readonly { path: string; content: string }[];

export type InstallInput = {
  extension: Extension;
  plan: Plan;
  settings: Record<string, boolean | string>;
  apps: readonly TargetApp[];
  source: LockedExtension["source"];
  /** A file of the extension's folder, by its path there. */
  extensionFile: (path: string) => string | undefined;
  /** A file of the project, at the head of the branch the install starts from. */
  projectFile: (path: string) => string | undefined;
  sdkFiles: SdkFiles;
  /**
   * A file of the version installed before, read again from its release: the base of a three-way
   * merge when the person changed a file the new version changes too. Absent for a first install.
   */
  baseFile?: (path: string) => string | undefined;
  /**
   * What the person renamed of the tables, by the name the module gives them (R17): written into
   * their files on a first install. On an update the file already holds them, and the merge keeps them.
   */
  renames?: Record<string, TableRename>;
};

/** A file both the person and the new version changed: merged as git does by the caller. */
export type FileMerge = { path: string; ancestor: string; ours: string; theirs: string };

export type InstallResult = {
  changes: Change[];
  lock: Lock;
  /** Why it cannot be installed as asked: nothing should be written. */
  problems: string[];
  /** What the person should know, which does not stop the install. */
  warnings: string[];
  /**
   * The files to merge before writing: their change holds the new version until then. Pure code
   * cannot merge texts; the API asks the executor (ADR 0034).
   */
  merges: FileMerge[];
  /** The tables it brings with the names they will have, for the console to let a person rename them. */
  tables: { original: string; name: string; columns: TableColumn[] }[];
};

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
/** The name of a kept table file in its folder: its name without folders nor extension. */
const keptName = (file: string) => file.split("/").at(-1)!.replace(/\.ts$/, "");
const identifier = (text: string) =>
  text.replace(/[^A-Za-z0-9]+(.)?/g, (_, next: string | undefined) => (next ?? "").toUpperCase());
/** An import of a file of a package, as the project writes it: without its extension. */
const moduleOf = (slug: string, file: string) => `@repo/${slug}/${file.replace(/\.ts$/, "")}`;

/**
 * Writes the lock under its name. A project made before the rename loses the old file, and its
 * bootstrap script, which reads the lock for the secrets of Local, is told the new name.
 */
function saveLock(changes: Changes, projectFile: (path: string) => string | undefined, lock: Lock) {
  changes.set(LOCK_FILE, json(lock));
  if (projectFile(OLD_LOCK_FILE) === undefined) return;
  changes.set(OLD_LOCK_FILE, null);
  const bootstrap = changes.get(BOOTSTRAP);
  if (bootstrap !== undefined) {
    changes.set(BOOTSTRAP, bootstrap.replaceAll(OLD_LOCK_FILE, LOCK_FILE));
  }
}

/** Changes kept by path: the last one written wins, as several steps may touch one file. */
class Changes {
  private readonly byPath = new Map<string, string | null>();

  constructor(private readonly read: (path: string) => string | undefined) {}

  /** The file as the changes so far leave it. */
  get(path: string) {
    if (this.byPath.has(path)) return this.byPath.get(path) ?? undefined;
    return this.read(path);
  }

  set(path: string, content: string | null) {
    if (content !== null && this.read(path) === content) this.byPath.delete(path);
    else this.byPath.set(path, content);
  }

  list(): Change[] {
    return [...this.byPath].map(([path, content]) => ({ path, content }));
  }
}

/** The entries of the `catalog:` of a `pnpm-workspace.yaml`, by name. */
export function catalogOf(yaml: string): Map<string, string> {
  const entries = new Map<string, string>();
  const lines = yaml.split("\n");
  const start = lines.findIndex((line) => /^catalog:\s*$/.test(line));
  if (start < 0) return entries;
  for (const line of lines.slice(start + 1)) {
    if (!/^\s/.test(line) && line.trim() !== "") break;
    const match = /^\s+"?([^"\s:]+(?::[^"\s:]+)?)"?\s*:\s*(.+?)\s*$/.exec(line);
    if (match) entries.set(match[1]!, match[2]!.replace(/^["']|["']$/g, ""));
  }
  return entries;
}

/** The catalog with `added` entries, each after `catalog:` in the order of its names. */
function withCatalog(yaml: string, added: Record<string, string>) {
  const names = Object.keys(added).sort();
  if (names.length === 0) return yaml;
  const lines = yaml.split("\n");
  let start = lines.findIndex((line) => /^catalog:\s*$/.test(line));
  if (start < 0) {
    lines.push("catalog:");
    start = lines.length - 1;
  }
  const quote = (name: string) => (/^[a-z0-9-]+$/.test(name) ? name : `"${name}"`);
  lines.splice(start + 1, 0, ...names.map((name) => `  ${quote(name)}: ${added[name]}`));
  return lines.join("\n");
}

/** A `package.json` with `dependencies` added, as `workspace:*` or `catalog:`. */
function withDependencies(text: string, dependencies: Record<string, string>) {
  const manifest = JSON.parse(text) as { dependencies?: Record<string, string> };
  const merged = { ...manifest.dependencies };
  for (const [name, range] of Object.entries(dependencies)) merged[name] ??= range;
  manifest.dependencies = Object.fromEntries(
    Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  return json(manifest);
}

/** The list of the extensions of an application, which it hands to `ExtensionsModule`. */
export function appRegistry(lock: Lock, folder: string, hasDatabase: boolean) {
  const imports: string[] = [];
  const entries: string[] = [];
  const calls: string[] = [];
  for (const [slug, locked] of Object.entries(lock.extensions).sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    if (!locked.apps.includes(folder)) continue;
    let index = 0;
    const local = () => `${identifier(slug)}${index++}`;
    const routes = locked.routes.map((route) => {
      const name = local();
      imports.push(`import ${name} from "${moduleOf(slug, route.file)}";`);
      return name;
    });
    const providers = locked.providers.map((provider) => {
      const name = local();
      imports.push(`import ${name} from "${moduleOf(slug, provider.file)}";`);
      return name;
    });
    const functions: string[] = [];
    const nodes = locked.nodes.map((node) => {
      const name = local();
      imports.push(`import ${name} from "${moduleOf(slug, node.file)}";`);
      functions.push(`  ${nodeFunction(node.file)}: ${name},`);
      return `${JSON.stringify(nodeName(node.file))}: ${name}`;
    });
    if (functions.length > 0) {
      calls.push(
        "",
        `/** The nodes of ${locked.id}, called in a step of a workflow. */`,
        `export const ${nodesObject(slug)} = nodeCalls(EXTENSIONS, ${JSON.stringify(slug)}, {`,
        ...functions,
        "});",
      );
    }
    entries.push(
      [
        "  {",
        `    slug: ${JSON.stringify(slug)},`,
        `    settings: ${JSON.stringify(locked.settings)},`,
        `    env: ${JSON.stringify(locked.env.map((variable) => variable.name))},`,
        `    routes: [${routes.join(", ")}],`,
        `    providers: [${providers.join(", ")}],`,
        ...(nodes.length > 0 ? [`    nodes: { ${nodes.join(", ")} },`] : []),
        `    overrides: ${JSON.stringify(locked.overrides)},`,
        "  },",
      ].join("\n"),
    );
  }
  return [
    "// Written by the tool from neithly-studio.extensions.json (ADR 0051), again on each install, update",
    "// or removal of an extension: change the extensions from the console, not here.",
    `import { type InstalledExtension, ${calls.length > 0 ? "nodeCalls, " : ""}nodeRunner } from "@repo/extension-sdk/nestjs";`,
    ...(hasDatabase ? [`import { DB } from "#src/database";`] : []),
    ...imports,
    "",
    "export const EXTENSIONS: InstalledExtension[] = [",
    ...entries,
    "];",
    "",
    "/** The providers of the app the extensions are lent, by name. */",
    `export const EXTENSION_SERVICES = { ${hasDatabase ? "db: DB" : ""} };`,
    "",
    "/** Runs a node by its names: how the steps written before the functions below call one. */",
    "export const runExtensionNode = nodeRunner(EXTENSIONS);",
    ...calls,
    "",
  ].join("\n");
}

/** The tables of the extensions, exported by the schema of `packages/db`. */
export function dbRegistry(lock: Lock) {
  const lines = [
    ...Object.entries(lock.extensions)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([slug, locked]) =>
        locked.tables.map((table) => `export * from "${moduleOf(slug, table.file)}";`),
      ),
    ...Object.entries(lock.kept ?? {})
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([slug, kept]) =>
        kept.tables.map((table) => `export * from "./kept/${slug}/${keptName(table.file)}";`),
      ),
  ];
  return [
    "// Written by the tool from neithly-studio.extensions.json (ADR 0051): the tables of the extensions.",
    ...lines,
    ...(lines.length === 0 ? ["export {};"] : []),
    "",
  ].join("\n");
}

const MODULE_IMPORTS = [
  `import { ExtensionsModule } from "@repo/extension-sdk/nestjs";`,
  `import { EXTENSION_SERVICES, EXTENSIONS } from "#src/extensions";`,
];
const MODULE_ENTRY = "ExtensionsModule.forRoot(EXTENSIONS, { services: EXTENSION_SERVICES }), ";

/** `app.module.ts` that imports the extensions, once; undefined when its shape is not known. */
export function withExtensionsModule(source: string): string | undefined {
  if (source.includes("ExtensionsModule")) return source;
  const imports = /@Module\(\{[\s\S]*?imports:\s*\[/.exec(source);
  if (!imports) return undefined;
  const at = imports.index + imports[0].length;
  const withEntry = `${source.slice(0, at)}${MODULE_ENTRY}${source.slice(at)}`;
  const lines = withEntry.split("\n");
  let last = -1;
  lines.forEach((line, index) => {
    if (/^import .* from ".*";$/.test(line) || /^} from ".*";$/.test(line)) last = index;
  });
  lines.splice(last + 1, 0, ...MODULE_IMPORTS);
  return lines.join("\n");
}

/** The package.json of the package of an extension in the project. */
function packageManifest(slug: string, dependencies: Record<string, string>) {
  return json({
    name: `@repo/${slug}`,
    private: true,
    type: "module",
    exports: { "./*": "./*.ts" },
    dependencies: Object.fromEntries(
      Object.entries(dependencies).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
  });
}

/** Whether a file of a plan goes to the project, for the kinds of its applications. */
const forApps = (target: string | undefined, apps: readonly TargetApp[]) =>
  target === undefined || apps.some((app) => app.kind === target);

/** A JSON value with its keys sorted. */
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, each]) => [key, sorted(each)]),
        )
      : value;

/** Whether a file says the same: a JSON file whatever the way the project's formatter left it. */
function sameFile(path: string, now: string | undefined, next: string) {
  if (now === undefined || now === next || !path.endsWith(".json")) return now === next;
  try {
    return JSON.stringify(sorted(JSON.parse(now))) === JSON.stringify(sorted(JSON.parse(next)));
  } catch {
    return false;
  }
}

/** The names of the functions of the nodes that are the same, in an application or an extension. */
function sameNames(lock: Lock, folders: readonly string[]) {
  const problems = new Set<string>();
  for (const folder of folders) {
    const objects = new Map<string, string>();
    for (const [key, locked] of Object.entries(lock.extensions)) {
      if (!locked.apps.includes(folder) || locked.nodes.length === 0) continue;
      const object = nodesObject(key);
      const other = objects.get(object);
      if (other) problems.add(`The nodes of ${key} and of ${other} would both be called ${object}`);
      objects.set(object, key);
      const functions = new Map<string, string>();
      for (const { file } of locked.nodes) {
        const name = nodeFunction(file);
        const same = functions.get(name);
        if (same) problems.add(`${file} and ${same} would both be called ${object}.${name}`);
        functions.set(name, file);
      }
    }
  }
  return [...problems];
}

/**
 * Writes the files the lock says, for every application it names, and the runtime they import: a
 * list written today may use what the runtime copied by an older tool lacks (ADR 0068).
 */
function writeRegistries(
  changes: Changes,
  lock: Lock,
  apps: Iterable<string>,
  sdkFiles: SdkFiles,
  problems: string[],
) {
  for (const file of sdkFiles) {
    const path = `${SDK_FOLDER}/${file.path}`;
    if (!sameFile(path, changes.get(path), file.content)) changes.set(path, file.content);
  }
  for (const folder of apps) {
    const hasDatabase = changes.get(`apps/${folder}/src/database.ts`) !== undefined;
    changes.set(`apps/${folder}/src/extensions.ts`, appRegistry(lock, folder, hasDatabase));
    const modulePath = `apps/${folder}/src/app.module.ts`;
    const module = changes.get(modulePath);
    if (module === undefined) {
      problems.push(`apps/${folder} has no src/app.module.ts: only a NestJS API takes a module`);
      continue;
    }
    const wired = withExtensionsModule(module);
    if (wired === undefined) {
      problems.push(
        `${modulePath} has no @Module({ imports: [...] }): add ExtensionsModule.forRoot(EXTENSIONS) to it by hand`,
      );
    } else changes.set(modulePath, wired);
  }
  const anyTable =
    Object.values(lock.extensions).some((locked) => locked.tables.length > 0) ||
    Object.keys(lock.kept ?? {}).length > 0;
  if (anyTable || changes.get("packages/db/src/extensions.ts") !== undefined) {
    changes.set("packages/db/src/extensions.ts", dbRegistry(lock));
  }
}

/** How many random bytes the manifest asks for the secret `env`, when it asks to generate it. */
export function generatedBytes(extension: Extension, env: string) {
  if (extension.kind !== "module") return undefined;
  for (const setting of Object.values(extension.settings ?? {})) {
    if (setting.type === "secret" && setting.env === env) return setting.generate;
  }
  return undefined;
}

/** What installing `input.extension` writes, or why it cannot. */
export function planInstall(input: InstallInput): InstallResult {
  const { extension, plan, apps, settings } = input;
  // Its package and its entry in the lock go by its owner and its name (`owner--name`).
  const slug = extension.key;
  const problems: string[] = [];
  const warnings: string[] = [];
  const changes = new Changes(input.projectFile);
  const lock = readLock(lockText(input.projectFile));
  const previous = lock.extensions[slug];
  const folder = `packages/${slug}`;

  if (extension.kind !== "module") problems.push(`${extension.id} is not a module`);
  // Its tables, variables and routes start with its name: two of one name would take the same.
  const namesake = Object.keys(lock.extensions).find(
    (key) => key !== slug && (key === extension.slug || key.endsWith(`--${extension.slug}`)),
  );
  if (namesake !== undefined) {
    problems.push(
      `${namesake} is in the project already: ${extension.id} has its name, so its tables and variables would be the same`,
    );
  }
  if (previous === undefined && input.projectFile(`${folder}/package.json`) !== undefined) {
    problems.push(`${folder} is already in the project, and is not ${extension.id}`);
  }
  if (apps.length === 0) problems.push("Choose at least one application");
  for (const app of apps) {
    if (!(extension.targets ?? []).includes(app.kind)) {
      problems.push(
        `apps/${app.folder} is a ${app.kind} application: ${extension.name} is for ${(extension.targets ?? []).join(", ")}`,
      );
    }
  }

  // Nothing more to say of a module that cannot go where it is asked.
  if (problems.length > 0) {
    return { changes: [], lock, problems, warnings, merges: [], tables: [] };
  }

  // Tables kept by an earlier removal: the package declares them again.
  for (const table of lock.kept?.[slug]?.tables ?? []) {
    changes.set(`${KEPT_FOLDER}/${slug}/${keptName(table.file)}.ts`, null);
  }
  if (lock.kept?.[slug]) {
    delete lock.kept[slug];
    if (Object.keys(lock.kept).length === 0) delete lock.kept;
  }

  // Its files, those of the kinds of its applications. A file the person changed since the tool
  // wrote it keeps their change: taken as is when the new version leaves it alone, merged when
  // both changed it.
  const files: string[] = [];
  const merges: FileMerge[] = [];
  const shown: { original: string; file: string; content: string }[] = [];
  const base = (path: string) => (previous ? input.baseFile?.(path) : undefined);
  for (const operation of plan.operations) {
    if (operation.op !== "files" || !forApps(operation.target, apps)) continue;
    for (const path of operation.paths) {
      let theirs = input.extensionFile(path);
      if (theirs === undefined) {
        problems.push(`The extension lacks ${path}, which its plan copies`);
        continue;
      }
      files.push(path);
      const target = `${folder}/${path}`;
      const ours = input.projectFile(target);
      const ancestor = base(path);
      const table = plan.operations.find((each) => each.op === "table" && each.file === path);
      if (table?.op === "table") {
        const renamed = renameTable(theirs, previous ? {} : (input.renames?.[table.name] ?? {}));
        if ("problems" in renamed) {
          problems.push(...renamed.problems.map((problem) => `${table.name}: ${problem}`));
        } else {
          // On an update, the names are those the project's file has: the person may have renamed.
          shown.push({ original: table.name, file: path, content: ours ?? renamed.content });
          theirs = renamed.content;
        }
      }
      if (ours !== undefined && ancestor !== undefined && ours !== ancestor && ours !== theirs) {
        if (theirs === ancestor) continue;
        merges.push({ path: target, ancestor, ours, theirs });
      } else if (previous && ours !== undefined && ancestor === undefined && ours !== theirs) {
        warnings.push(
          `${target} is replaced: the version installed could not be read to keep your changes`,
        );
      }
      changes.set(target, theirs);
    }
  }
  for (const stale of previous?.files ?? []) {
    if (files.includes(stale)) continue;
    const target = `${folder}/${stale}`;
    const ours = input.projectFile(target);
    if (ours !== undefined && base(stale) !== undefined && ours !== base(stale)) {
      warnings.push(`${target} is removed with your changes: the new version no longer has it`);
    }
    changes.set(target, null);
  }

  // Its dependencies, from the catalog of the project.
  const workspace = changes.get("pnpm-workspace.yaml") ?? "";
  const catalog = catalogOf(workspace);
  const wanted: Record<string, string> = {};
  for (const operation of plan.operations) {
    if (operation.op === "dependency") Object.assign(wanted, operation.catalog);
  }
  const tables = plan.operations.flatMap((each) => (each.op === "table" ? [each] : []));
  const added: Record<string, string> = {};
  for (const [name, range] of Object.entries(wanted)) {
    const known = catalog.get(name);
    if (known === undefined) added[name] = range;
    else if (known !== range) {
      warnings.push(`${name}: the project's ${known} is kept, the extension asks ${range}`);
    }
  }
  for (const needed of ["zod", ...(tables.length > 0 ? ["drizzle-orm"] : [])]) {
    if (!catalog.has(needed) && !(needed in added)) {
      problems.push(
        `The catalog of pnpm-workspace.yaml has no ${needed}, which the extension needs`,
      );
    }
  }
  changes.set("pnpm-workspace.yaml", withCatalog(workspace, added));
  const packageDependencies: Record<string, string> = {
    "@repo/extension-sdk": "workspace:*",
    zod: "catalog:",
    ...(tables.length > 0 ? { "drizzle-orm": "catalog:" } : {}),
    ...Object.fromEntries(Object.keys(wanted).map((name) => [name, "catalog:"])),
  };
  changes.set(`${folder}/package.json`, packageManifest(slug, packageDependencies));

  // The applications: their dependencies (bundled code resolves its imports from the app), and
  // their variables.
  const variables = plan.operations.flatMap((each) => (each.op === "env" ? [each] : []));
  for (const app of apps) {
    const manifestPath = `apps/${app.folder}/package.json`;
    const manifest = changes.get(manifestPath);
    if (manifest === undefined) {
      problems.push(`apps/${app.folder} has no package.json`);
      continue;
    }
    changes.set(
      manifestPath,
      withDependencies(manifest, {
        "@repo/extension-sdk": "workspace:*",
        [`@repo/${slug}`]: "workspace:*",
        ...Object.fromEntries(
          Object.keys(packageDependencies)
            .filter((name) => !name.startsWith("@repo/"))
            .map((name) => [name, "catalog:"]),
        ),
      }),
    );
    const examplePath = `apps/${app.folder}/.env.example`;
    const example = changes.get(examplePath) ?? "";
    const missing = variables.filter(
      (variable) => !new RegExp(`^${variable.name}=`, "m").test(example),
    );
    if (missing.length > 0) {
      const lines = missing.map(
        (variable) => `${variable.name}=${variable.secret ? "" : (variable.default ?? "")}`,
      );
      const separator = example === "" || example.endsWith("\n") ? "" : "\n";
      changes.set(
        examplePath,
        `${example}${separator}# ${extension.name} (${extension.id})\n${lines.join("\n")}\n`,
      );
    }
  }

  // The tables, through packages/db.
  if (tables.length > 0) {
    const schemaPath = "packages/db/src/schema.ts";
    const schema = changes.get(schemaPath);
    if (schema === undefined) {
      problems.push(`The project has no ${schemaPath}: add the database to it first`);
    } else {
      if (!schema.includes(`from "./extensions"`)) {
        const separator = schema === "" || schema.endsWith("\n") ? "" : "\n";
        changes.set(schemaPath, `${schema}${separator}export * from "./extensions";\n`);
      }
      const dbManifest = changes.get("packages/db/package.json");
      if (dbManifest !== undefined) {
        changes.set(
          "packages/db/package.json",
          withDependencies(dbManifest, { [`@repo/${slug}`]: "workspace:*" }),
        );
      }
    }
  }

  const nameOf = (original: string, file: string) =>
    tableNameOf(shown.find((each) => each.file === file)?.content ?? "") ?? original;
  // Two tables of one name in a database: the second would fail at the migration.
  const takenBy = new Map(
    Object.entries(lock.extensions).flatMap(([key, locked]) =>
      key === slug ? [] : locked.tables.map((table) => [table.name, key] as const),
    ),
  );
  const seen = new Set<string>();
  for (const { name, file } of tables) {
    const now = nameOf(name, file);
    const other = takenBy.get(now);
    if (other !== undefined) problems.push(`The table ${now} is the table of ${other} already`);
    else if (seen.has(now)) problems.push(`Two tables of the module are named ${now}`);
    seen.add(now);
  }
  const appFolders = [...new Set([...(previous?.apps ?? []), ...apps.map((app) => app.folder)])];
  const routes = plan.operations.flatMap((each) =>
    each.op === "route" ? [{ method: each.method, path: each.path, file: each.file }] : [],
  );
  lock.extensions[slug] = {
    id: extension.id,
    version: extension.version,
    settings,
    plan: planKey(plan.settings),
    apps: appFolders,
    source: input.source,
    files,
    tables: tables.map(({ name, file }) => ({ name: nameOf(name, file), file })),
    env: variables.map((variable) => {
      const generate = generatedBytes(extension, variable.name);
      return {
        name: variable.name,
        secret: variable.secret ?? false,
        ...(generate === undefined ? {} : { generate }),
      };
    }),
    routes,
    providers: plan.operations.flatMap((each) =>
      each.op === "provider" ? [{ kind: each.kind, name: each.name, file: each.file }] : [],
    ),
    nodes: plan.operations.flatMap((each) =>
      each.op === "node" ? [{ file: each.file, category: each.category }] : [],
    ),
    overrides: keptOverrides(previous?.overrides ?? {}, routes, warnings),
  };
  problems.push(...sameNames(lock, appFolders));
  saveLock(changes, input.projectFile, lock);
  writeRegistries(changes, lock, appFolders, input.sdkFiles, problems);

  return {
    changes: changes.list(),
    lock,
    problems,
    warnings,
    merges,
    tables: shown.map(({ original, content }) => ({
      original,
      name: tableNameOf(content) ?? original,
      columns: columnsOf(content),
    })),
  };
}

/** The overrides of the routes the new plan still has; a dropped one is said. */
function keptOverrides(
  overrides: Record<string, LockedOverride>,
  routes: readonly { method: string; path: string }[],
  warnings: string[],
) {
  const known = new Set(routes.map((route) => `${route.method} ${route.path}`));
  for (const key of Object.keys(overrides)) {
    if (!known.has(key)) warnings.push(`${key} is gone from this version: its override goes too`);
  }
  return Object.fromEntries(Object.entries(overrides).filter(([key]) => known.has(key)));
}

export type OverridesInput = {
  slug: string;
  /** By `METHOD /path` as the extension says it; a route left out takes its own settings again. */
  overrides: Record<string, LockedOverride>;
  projectFile: (path: string) => string | undefined;
  sdkFiles: SdkFiles;
};

/**
 * What changing the routes of an installed module writes (ADR 0051): only the lock file and the
 * lists of its applications, never the files of its package, so that an update keeps them.
 */
export function planOverrides({ slug, overrides, projectFile, sdkFiles }: OverridesInput) {
  const problems: string[] = [];
  const changes = new Changes(projectFile);
  const lock = readLock(lockText(projectFile));
  const locked = lock.extensions[slug];
  if (!locked) {
    problems.push(`The branch has no extension ${slug}`);
    return { changes: [], lock, problems };
  }
  const known = new Set(locked.routes.map((route) => `${route.method} ${route.path}`));
  for (const key of Object.keys(overrides)) {
    if (!known.has(key)) problems.push(`${slug} has no route ${key}`);
  }
  const answered = new Map<string, string>();
  for (const route of locked.routes) {
    const key = `${route.method} ${route.path}`;
    const at = `${route.method} ${overrides[key]?.path ?? route.path}`;
    const other = answered.get(at);
    if (other) problems.push(`${key} and ${other} would both answer ${at}`);
    answered.set(at, key);
  }
  if (problems.length > 0) return { changes: [], lock, problems };
  // An empty override is no override.
  locked.overrides = Object.fromEntries(
    Object.entries(overrides).filter(([, override]) => Object.keys(override).length > 0),
  );
  saveLock(changes, projectFile, lock);
  writeRegistries(changes, lock, locked.apps, sdkFiles, problems);
  return { changes: changes.list(), lock, problems };
}

/** A `package.json` without `dependencies` named. */
function withoutDependencies(text: string, names: readonly string[]) {
  const manifest = JSON.parse(text) as { dependencies?: Record<string, string> };
  if (!manifest.dependencies || !names.some((name) => name in manifest.dependencies!)) return text;
  manifest.dependencies = Object.fromEntries(
    Object.entries(manifest.dependencies).filter(([name]) => !names.includes(name)),
  );
  return json(manifest);
}

/** `.env.example` without the variables of the extension `id` and the line the install wrote above them. */
function withoutVariables(text: string, names: readonly string[], id: string) {
  return text
    .split("\n")
    .filter(
      (line) =>
        !(line.startsWith("# ") && line.endsWith(`(${id})`)) &&
        !names.some((name) => line.startsWith(`${name}=`)),
    )
    .join("\n");
}

export type RemoveInput = {
  slug: string;
  /** Drop its tables and their rows too: the next migration of the project has the DROP. */
  deleteTables: boolean;
  projectFile: (path: string) => string | undefined;
  sdkFiles: SdkFiles;
};

export type RemoveResult = Omit<InstallResult, "merges" | "tables"> & {
  /** The tables kept, their rows with them, or dropped by the next migration. */
  tables: { name: string; kept: boolean }[];
};

/**
 * What removing a module from a project writes: the reverse of its install, but its tables. Their
 * declarations move to `packages/db/src/kept/<slug>/`, so that the next migration drops nothing
 * and adding the module again finds its rows; `deleteTables` lets them go.
 */
export function planRemove({
  slug,
  deleteTables,
  projectFile,
  sdkFiles,
}: RemoveInput): RemoveResult {
  const problems: string[] = [];
  const warnings: string[] = [];
  const changes = new Changes(projectFile);
  const lock = readLock(lockText(projectFile));
  const locked = lock.extensions[slug];
  if (!locked) {
    problems.push(`The branch has no extension ${slug}`);
    return { changes: [], lock, problems, warnings, tables: [] };
  }
  const folder = `packages/${slug}`;

  // Its tables, kept unless asked: the declaration first, before the package goes.
  const keep = !deleteTables && locked.tables.length > 0;
  if (keep) {
    for (const table of locked.tables) {
      const content = projectFile(`${folder}/${table.file}`);
      if (content === undefined) {
        problems.push(
          `${folder}/${table.file} is not there: the table ${table.name} cannot be kept`,
        );
        continue;
      }
      if (/from "\.{1,2}\//.test(content)) {
        warnings.push(
          `${table.file} imports other files of the module: check ${KEPT_FOLDER}/${slug} builds`,
        );
      }
      changes.set(`${KEPT_FOLDER}/${slug}/${keptName(table.file)}.ts`, content);
    }
    lock.kept = { ...lock.kept, [slug]: { tables: locked.tables } };
  }

  // Its package.
  for (const file of [...locked.files, "package.json"]) changes.set(`${folder}/${file}`, null);

  // What links the project to it.
  delete lock.extensions[slug];
  const dependency = `@repo/${slug}`;
  for (const app of locked.apps) {
    const manifestPath = `apps/${app}/package.json`;
    const manifest = changes.get(manifestPath);
    if (manifest !== undefined)
      changes.set(manifestPath, withoutDependencies(manifest, [dependency]));
    const examplePath = `apps/${app}/.env.example`;
    const example = changes.get(examplePath);
    if (example !== undefined) {
      changes.set(
        examplePath,
        withoutVariables(
          example,
          locked.env.map((variable) => variable.name),
          locked.id,
        ),
      );
    }
  }
  const dbManifest = changes.get("packages/db/package.json");
  if (dbManifest !== undefined) {
    let next = withoutDependencies(dbManifest, [dependency]);
    // The kept tables still use the SDK's defineTable.
    if (keep) next = withDependencies(next, { "@repo/extension-sdk": "workspace:*" });
    changes.set("packages/db/package.json", next);
  }

  saveLock(changes, projectFile, lock);
  writeRegistries(changes, lock, locked.apps, sdkFiles, problems);

  return {
    changes: changes.list(),
    lock,
    problems,
    warnings,
    tables: locked.tables.map((table) => ({ name: table.name, kept: keep })),
  };
}
