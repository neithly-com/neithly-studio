import { z } from "zod";

/**
 * The plan of an extension (ADR 0051): what installing it does to a project, for one combination
 * of its plan settings. A closed list of operations, each one the tool knows how to show, apply and
 * undo; an unknown one is refused. The tool never runs the code of an extension to install it: it
 * reads this. Browser-safe, as the console shows a plan before it is applied.
 */

/** The version of the plan format this tool reads. */
export const PLAN_VERSION = 1;

const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;

/**
 * A file of the package, relative to its root: no absolute path, no `..`, no backslash. Every path
 * of a plan stays inside `packages/<slug>` of the project.
 */
const packagePath = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.includes("\\") &&
      !path.split("/").some((part) => part === ".." || part === "." || part === ""),
    { message: "A path inside the package" },
  );

/** An npm package name, scoped or not. */
const npmName = z.string().regex(/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/);

const operationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("files"),
    paths: z.array(packagePath).min(1),
    /** Copied only for the applications of this kind; for all when absent. */
    target: z.string().regex(ID).optional(),
  }),
  z.object({
    op: z.literal("dependency"),
    /** Added to the catalog of the project, by name and range. */
    catalog: z.record(npmName, z.string().min(1).max(100)),
  }),
  z.object({
    op: z.literal("table"),
    name: z.string().regex(/^[a-z][a-z0-9_]*$/),
    file: packagePath,
  }),
  z.object({
    op: z.literal("route"),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z.string().regex(/^\/[A-Za-z0-9/:_.-]*$/),
    file: packagePath,
  }),
  z.object({
    op: z.literal("provider"),
    kind: z.string().regex(ID),
    name: z.string().regex(ID),
    file: packagePath,
  }),
  z.object({ op: z.literal("node"), file: packagePath, category: z.string().regex(ID) }),
  z.object({ op: z.literal("workflow"), file: packagePath }),
  z.object({
    op: z.literal("env"),
    name: z.string().regex(ENV_NAME),
    secret: z.boolean().optional(),
    default: z.string().max(1000).optional(),
  }),
  z.object({
    op: z.literal("hook"),
    /** A named, versioned hook point of the generator base: `api.imports@1`. */
    at: z.string().regex(/^[a-z]+(\.[a-z-]+)+@[1-9]\d*$/),
    import: z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/),
    /** A module of the package: `@repo/<slug>` or one of its files. */
    from: z.string().regex(/^@repo\/[a-z][a-z0-9-]*(\/[A-Za-z0-9_./-]+)?$/),
  }),
]);
export type PlanOperation = z.infer<typeof operationSchema>;

/** The values of the plan settings a plan is for: a boolean or the option of a choice. */
const planSettings = z.record(
  z.string().regex(/^[a-z][A-Za-z0-9]*$/),
  z.union([z.boolean(), z.string().regex(ID)]),
);

export const planSchema = z.object({
  plan: z.literal(PLAN_VERSION),
  settings: planSettings,
  operations: z.array(operationSchema),
});
export type Plan = z.infer<typeof planSchema>;

/** The suffix each operation that names a file expects: how the SDK found it. */
const SUFFIXES: Partial<Record<PlanOperation["op"], readonly string[]>> = {
  table: [".table.ts"],
  route: [".route.ts"],
  provider: [".provider.ts"],
  node: [".node.ts"],
  workflow: [".workflow.ts", ".function.ts", ".event.ts"],
};

/**
 * What is wrong with a plan for the extension of `slug` (its name) and `key` (its owner and its
 * name, which name its package), one line each, beyond its shape: a name without the prefix of the
 * extension, a file the plan does not copy or of the wrong suffix, a
 * hook into another package, the same table, route or variable twice.
 */
export function problemsOfPlan(plan: Plan, slug: string, key = slug): string[] {
  const problems: string[] = [];
  const tablePrefix = `${slug.replaceAll("-", "_")}_`;
  const envPrefix = `${slug.toUpperCase().replaceAll("-", "_")}_`;
  const copied = new Set(
    plan.operations.flatMap((each) => (each.op === "files" ? each.paths : [])),
  );
  const seen = new Set<string>();
  const once = (key: string, what: string) => {
    if (seen.has(key)) problems.push(`${what} is there twice`);
    seen.add(key);
  };
  for (const [index, operation] of plan.operations.entries()) {
    const at = `operations.${index}`;
    if ("file" in operation) {
      if (!copied.has(operation.file)) {
        problems.push(`${at}.file: ${operation.file} is not among the files the plan copies`);
      }
      const suffixes = SUFFIXES[operation.op] ?? [];
      if (!suffixes.some((suffix) => operation.file.endsWith(suffix))) {
        problems.push(`${at}.file: a ${operation.op} is in a file ending ${suffixes.join(" or ")}`);
      }
    }
    switch (operation.op) {
      case "table":
        if (!operation.name.startsWith(tablePrefix)) {
          problems.push(`${at}.name: a table of the extension starts with ${tablePrefix}`);
        }
        once(`table ${operation.name}`, `The table ${operation.name}`);
        break;
      case "env":
        if (!operation.name.startsWith(envPrefix)) {
          problems.push(`${at}.name: a variable of the extension starts with ${envPrefix}`);
        }
        once(`env ${operation.name}`, `The variable ${operation.name}`);
        break;
      case "route":
        once(
          `route ${operation.method} ${operation.path}`,
          `The route ${operation.method} ${operation.path}`,
        );
        break;
      case "provider":
        once(
          `provider ${operation.kind} ${operation.name}`,
          `The provider ${operation.kind} ${operation.name}`,
        );
        break;
      case "hook":
        if (operation.from !== `@repo/${key}` && !operation.from.startsWith(`@repo/${key}/`)) {
          problems.push(
            `${at}.from: a hook imports from the package of the extension, @repo/${key}`,
          );
        }
        break;
    }
  }
  return problems;
}

/**
 * The name of the plan of `settings` among those of a version, `plans/<key>.json`: the settings
 * sorted by name, `name=value` joined by commas, `default` when there are none. Readable, stable,
 * and safe as a file name since names and options are plain words.
 */
export function planKey(settings: Record<string, boolean | string>): string {
  const entries = Object.entries(settings).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return entries.length === 0
    ? "default"
    : entries.map(([name, value]) => `${name}=${value}`).join(",");
}
