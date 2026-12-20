import { z } from "zod";

import type { Extension } from "./extension";
import { type Plan, planKey } from "./plan";

/**
 * What installing an extension writes in a project (ADR 0051), worked out from its plan and the
 * files of the project, without writing anything: the API commits the changes in a branch, the
 * console shows them first. Browser-safe and pure, so that both see the same thing.
 *
 * The extension writes only in its own package, `packages/<slug>` (`@repo/<slug>`). What links the
 * rest of the project to it the tool writes itself, from the lock file `nocode.extensions.json`:
 *
 * - `apps/<app>/src/extensions.ts`, the list of the extensions of an application, and once the
 *   import of `ExtensionsModule` in its `app.module.ts`;
 * - `packages/db/src/extensions.ts`, the tables of the extensions, and once its export from
 *   `schema.ts`;
 * - the dependencies of the packages, the catalog, the variables of `.env.example`.
 */

export const LOCK_FILE = "nocode.extensions.json";
/** Where the runtime of the extensions lives in a project, copied from the tool on first need. */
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
  env: z.array(z.object({ name: z.string(), secret: z.boolean() })),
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
  /** The files of the runtime package of the tool, by their path in it. */
  sdkFiles: readonly { path: string; content: string }[];
  /**
   * A file of the version installed before, read again from its release: the base of a three-way
   * merge when the person changed a file the new version changes too. Absent for a first install.
   */
  baseFile?: (path: string) => string | undefined;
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
};

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const identifier = (text: string) =>
  text.replace(/[^A-Za-z0-9]+(.)?/g, (_, next: string | undefined) => (next ?? "").toUpperCase());
/** An import of a file of a package, as the project writes it: without its extension. */
const moduleOf = (slug: string, file: string) => `@repo/${slug}/${file.replace(/\.ts$/, "")}`;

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
    entries.push(
      [
        "  {",
        `    slug: ${JSON.stringify(slug)},`,
        `    settings: ${JSON.stringify(locked.settings)},`,
        `    env: ${JSON.stringify(locked.env.map((variable) => variable.name))},`,
        `    routes: [${routes.join(", ")}],`,
        `    providers: [${providers.join(", ")}],`,
        `    overrides: ${JSON.stringify(locked.overrides)},`,
        "  },",
      ].join("\n"),
    );
  }
  return [
    "// Written by the tool from nocode.extensions.json (ADR 0051), again on each install, update",
    "// or removal of an extension: change the extensions from the console, not here.",
    `import type { InstalledExtension } from "@repo/extension-sdk/nestjs";`,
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
  ].join("\n");
}

/** The tables of the extensions, exported by the schema of `packages/db`. */
export function dbRegistry(lock: Lock) {
  const lines = Object.entries(lock.extensions)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([slug, locked]) =>
      locked.tables.map((table) => `export * from "${moduleOf(slug, table.file)}";`),
    );
  return [
    "// Written by the tool from nocode.extensions.json (ADR 0051): the tables of the extensions.",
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

/** Writes the files the lock says, for every application it names. */
function writeRegistries(changes: Changes, lock: Lock, apps: Iterable<string>, problems: string[]) {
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
  const anyTable = Object.values(lock.extensions).some((locked) => locked.tables.length > 0);
  if (anyTable || changes.get("packages/db/src/extensions.ts") !== undefined) {
    changes.set("packages/db/src/extensions.ts", dbRegistry(lock));
  }
}

/** What installing `input.extension` writes, or why it cannot. */
export function planInstall(input: InstallInput): InstallResult {
  const { extension, plan, apps, settings } = input;
  const slug = extension.slug;
  const problems: string[] = [];
  const warnings: string[] = [];
  const changes = new Changes(input.projectFile);
  const lock = readLock(input.projectFile(LOCK_FILE));
  const previous = lock.extensions[slug];
  const folder = `packages/${slug}`;

  if (extension.kind !== "module") problems.push(`${extension.id} is not a module`);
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
  if (problems.length > 0) return { changes: [], lock, problems, warnings, merges: [] };

  // Its files, those of the kinds of its applications. A file the person changed since the tool
  // wrote it keeps their change: taken as is when the new version leaves it alone, merged when
  // both changed it.
  const files: string[] = [];
  const merges: FileMerge[] = [];
  const base = (path: string) => (previous ? input.baseFile?.(path) : undefined);
  for (const operation of plan.operations) {
    if (operation.op !== "files" || !forApps(operation.target, apps)) continue;
    for (const path of operation.paths) {
      const theirs = input.extensionFile(path);
      if (theirs === undefined) {
        problems.push(`The extension lacks ${path}, which its plan copies`);
        continue;
      }
      files.push(path);
      const target = `${folder}/${path}`;
      const ours = input.projectFile(target);
      const ancestor = base(path);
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

  // The runtime, the first time an extension comes.
  if (input.projectFile(`${SDK_FOLDER}/package.json`) === undefined) {
    for (const file of input.sdkFiles) changes.set(`${SDK_FOLDER}/${file.path}`, file.content);
  }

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

  const appFolders = [...new Set([...(previous?.apps ?? []), ...apps.map((app) => app.folder)])];
  lock.extensions[slug] = {
    id: extension.id,
    version: extension.version,
    settings,
    plan: planKey(plan.settings),
    apps: appFolders,
    source: input.source,
    files,
    tables: tables.map(({ name, file }) => ({ name, file })),
    env: variables.map((variable) => ({ name: variable.name, secret: variable.secret ?? false })),
    routes: plan.operations.flatMap((each) =>
      each.op === "route" ? [{ method: each.method, path: each.path, file: each.file }] : [],
    ),
    providers: plan.operations.flatMap((each) =>
      each.op === "provider" ? [{ kind: each.kind, name: each.name, file: each.file }] : [],
    ),
    nodes: plan.operations.flatMap((each) =>
      each.op === "node" ? [{ file: each.file, category: each.category }] : [],
    ),
    overrides: previous?.overrides ?? {},
  };
  changes.set(LOCK_FILE, json(lock));
  writeRegistries(changes, lock, appFolders, problems);

  return { changes: changes.list(), lock, problems, warnings, merges };
}
