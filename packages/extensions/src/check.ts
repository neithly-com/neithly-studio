import { type BuildDefinition, buildPlans } from "./build";
import { engineVersion, extensionSchema, slugOf, toolEngine } from "./extension";
import { missingHookPoints } from "./hook-points";
import { hookPoint } from "./index";
import { planSchema, problemsOfPlan } from "./plan";

/**
 * The first level of `neithly-studio extension check` (ADR 0051): what can be told of an extension from its
 * files alone, without building a project. Its manifest, what presents it, and for a module its
 * plans, against those its `extension.ts` builds and the permissions it asks.
 */

/** The size of an image of the extension, as read from its file; none when it is not one. */
export type ImageSize = { width: number; height: number } | undefined;

export interface CheckInput {
  /** `extension.json`, parsed; undefined when it is not JSON. */
  manifest: unknown;
  /** What `extension.ts` gives, for a module: undefined when it has none. */
  definition?: BuildDefinition | undefined;
  /** The text files of the extension, by their path in it. */
  files: Readonly<Record<string, string>>;
  /** Its images, by their path: what its icon and its banner name. */
  images: Readonly<Record<string, ImageSize>>;
}

const ICON = { width: 256, height: 256 };
const BANNER = { width: 1280, height: 320 };

/** The width and height of a PNG, from its first bytes; none for another file. */
export function pngSize(bytes: Uint8Array): ImageSize {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((byte, index) => bytes[index] !== byte)) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The same JSON, its keys in one order: a plan written by hand compares with one built. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
  );
}

/** What is wrong with an extension, one line each: none when it passes the first level. */
export function checkExtension({ manifest, definition, files, images }: CheckInput): string[] {
  if (manifest === undefined) return ["extension.json is missing, or is not JSON"];
  const parsed = extensionSchema.safeParse(manifest);
  if (!parsed.success) {
    return parsed.error.issues.map(
      (issue) => `extension.json: ${issue.path.join(".") || "(root)"}: ${issue.message}`,
    );
  }
  const extension = parsed.data;
  const problems: string[] = [];
  const present = extension as {
    manifest?: number;
    license?: string;
    icon?: string;
    banner?: string;
    docs?: { readme?: string };
    permissions?: { tables?: string[]; routes?: string[]; env?: string[]; hooks?: string[] };
    engines?: Parameters<typeof toolEngine>[0];
  };

  // What presents it on the marketplace: a card and a page.
  if (!extension.description) problems.push("extension.json: no description");
  if (!present.license) problems.push("extension.json: no license");
  const readme = present.docs?.readme ?? "README.md";
  if (files[readme] === undefined) problems.push(`${readme}: no README`);
  const sized = (
    path: string | undefined,
    want: { width: number; height: number },
    what: string,
  ) => {
    if (path === undefined) return;
    const size = images[path];
    if (size === undefined) problems.push(`${path}: the ${what} is not a PNG of the extension`);
    else if (size.width !== want.width || size.height !== want.height) {
      problems.push(
        `${path}: the ${what} is ${size.width} × ${size.height}, and should be ${want.width} × ${want.height}`,
      );
    }
  };
  if (present.icon === undefined) problems.push("extension.json: no icon");
  sized(present.icon, ICON, "icon");
  sized(present.banner, BANNER, "banner");

  if (extension.kind !== "module") return problems;
  if (definition === undefined) {
    return [...problems, "extension.ts: a module builds its plans from it"];
  }
  if (definition.id !== extension.id) {
    problems.push(`extension.ts: its id ${definition.id} is not ${extension.id} of extension.json`);
  }

  const built = buildPlans(definition, files);
  problems.push(...built.problems);
  const permissions = present.permissions ?? {};
  for (const { key, plan } of built.plans) {
    const path = `plans/${key}.json`;
    const text = files[path];
    if (text === undefined) {
      problems.push(`${path} is missing: run neithly-studio extension build`);
      continue;
    }
    let written: unknown;
    try {
      written = planSchema.parse(JSON.parse(text));
    } catch {
      problems.push(`${path} is not a plan: run neithly-studio extension build`);
      continue;
    }
    if (JSON.stringify(canonical(written)) !== JSON.stringify(canonical(plan))) {
      problems.push(`${path} is not what extension.ts builds: run neithly-studio extension build`);
    }
    for (const problem of problemsOfPlan(plan, slugOf(extension.id))) {
      problems.push(`${path}: ${problem}`);
    }
    for (const target of extension.targets ?? []) {
      for (const problem of missingHookPoints(plan, target, target)) {
        problems.push(`${path}: ${problem}`);
      }
    }
    // What it touches is asked before it is installed: nothing it does is left out of that.
    for (const operation of plan.operations) {
      const [list, name] =
        operation.op === "table"
          ? (["tables", operation.name] as const)
          : operation.op === "route"
            ? (["routes", `${operation.method} ${operation.path}`] as const)
            : operation.op === "env"
              ? (["env", operation.name] as const)
              : operation.op === "hook"
                ? (["hooks", operation.at] as const)
                : [undefined, undefined];
      if (list && !(permissions[list] ?? []).includes(name)) {
        problems.push(
          `extension.json: permissions.${list} does not name ${name}, which ${path} has`,
        );
      }
      // An older tool has no such point: it must not offer the extension.
      const since = operation.op === "hook" ? hookPoint(operation.at)?.since : undefined;
      const engine = toolEngine(present.engines);
      if (since !== undefined && (engine === undefined || engineVersion(engine) < since)) {
        problems.push(
          `extension.json: engines["neithly-studio"] has to be >=${since} or later, the first version with ${name}`,
        );
      }
    }
  }
  return [...new Set(problems)];
}
