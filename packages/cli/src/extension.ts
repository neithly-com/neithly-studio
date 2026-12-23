import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { join, relative, sep } from "node:path";
import { runInNewContext } from "node:vm";

import * as sdk from "@repo/extension-sdk";
import { type BuildDefinition, buildPlans } from "@repo/extensions/build";
import { checkExtension, type ImageSize, pngSize } from "@repo/extensions/check";

/**
 * `neithly-studio extension init | build | check` (ADR 0051): what an author of an extension runs in its
 * folder. `build` writes the plans of a module from its `extension.ts` and the suffixes of its
 * files; `check` is the first level, the files alone.
 */

/** Why `extension.ts` cannot be read: said as is, exit code 2. */
export class ExtensionError extends Error {}

/** The most files and bytes read from a folder: an extension is a few sources. */
const MAX_FILES = 2000;
const MAX_BYTES = 5 * 1024 * 1024;
const SKIPPED = new Set(["node_modules", ".git", "dist"]);
const TEXT = /\.(ts|tsx|js|mjs|json|md|sql|txt|yaml|yml|css|html)$/;
/** A licence file is text, whatever it is called: it is often without an extension. */
const LICENCE = /^(LICEN[CS]E|COPYING|NOTICE)([-.].*)?$/;

/** The files of an extension, by their path in it with `/`: the texts, and the size of each PNG. */
export async function readExtension(folder: string) {
  const files: Record<string, string> = {};
  const images: Record<string, ImageSize> = {};
  let count = 0;
  const visit = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
        continue;
      }
      if (!entry.isFile()) continue;
      count += 1;
      if (count > MAX_FILES) throw new ExtensionError(`More than ${MAX_FILES} files in ${folder}`);
      const name = relative(folder, path).split(sep).join("/");
      if ((await stat(path)).size > MAX_BYTES) continue;
      if (name.endsWith(".png")) images[name] = pngSize(await readFile(path));
      else if (TEXT.test(name) || LICENCE.test(name)) files[name] = await readFile(path, "utf8");
    }
  };
  await visit(folder);
  return { files, images };
}

const SDK_IMPORT =
  /^\s*import\s+(type\s+)?\{[^}]*\}\s+from\s+["']@repo\/extension-sdk["'];?[ \t]*$/gm;

/**
 * What `extension.ts` gives, run with the SDK of the CLI: its conditions are functions. It may
 * import the SDK only, so that it runs without the packages of the extension installed.
 */
export function evaluateDefinition(text: string): BuildDefinition {
  const code = text.replaceAll(SDK_IMPORT, "");
  if (/^\s*import\s/m.test(code)) {
    throw new ExtensionError("extension.ts imports only from @repo/extension-sdk");
  }
  let script: string;
  try {
    script = stripTypeScriptTypes(code).replace(/^\s*export\s+default\s+/m, "result.value = ");
  } catch (error) {
    throw new ExtensionError(`extension.ts cannot be read: ${(error as Error).message}`);
  }
  const result: { value?: unknown } = {};
  try {
    runInNewContext(script, { ...sdk, result }, { filename: "extension.ts", timeout: 1000 });
  } catch (error) {
    throw new ExtensionError(`extension.ts fails: ${(error as Error).message}`);
  }
  const value = result.value as BuildDefinition | undefined;
  if (typeof value?.id !== "string") {
    throw new ExtensionError("extension.ts has no export default defineExtension({ id, … })");
  }
  return value;
}

function definitionIn(files: Record<string, string>) {
  const text = files["extension.ts"];
  return text === undefined ? undefined : evaluateDefinition(text);
}

/** Writes `plans/<key>.json` of each combination; gives the problems found on the way. */
export async function buildExtension(folder: string) {
  const { files } = await readExtension(folder);
  const definition = definitionIn(files);
  if (!definition) throw new ExtensionError(`No extension.ts in ${folder}`);
  const built = buildPlans(definition, files);
  await mkdir(join(folder, "plans"), { recursive: true });
  for (const { key, plan } of built.plans) {
    await writeFile(join(folder, "plans", `${key}.json`), `${JSON.stringify(plan, null, 2)}\n`);
  }
  return { plans: built.plans.map(({ key }) => `plans/${key}.json`), problems: built.problems };
}

/** The first level of the check: the problems, none when it passes. */
export async function checkExtensionFolder(folder: string) {
  const { files, images } = await readExtension(folder);
  let manifest: unknown;
  try {
    manifest =
      files["extension.json"] === undefined ? undefined : JSON.parse(files["extension.json"]);
  } catch {
    manifest = undefined;
  }
  return checkExtension({ manifest, definition: definitionIn(files), files, images });
}

/** A module to start from: its manifest, its `extension.ts`, a route, a README. */
export async function initExtension(folder: string, id: string) {
  if (!/^[a-z0-9-]+\/[a-z][a-z0-9-]*$/.test(id)) {
    throw new ExtensionError(
      `${id} is not owner/name: the owner of its GitHub repository, then a name in lower case`,
    );
  }
  const existing = await readdir(folder).catch(() => []);
  if (existing.length > 0) throw new ExtensionError(`${folder} is not empty`);
  const name = id.split("/")[1]!;
  const title = name.replaceAll("-", " ").replace(/^./, (first) => first.toUpperCase());
  const route = `/${name}`;
  const manifest = {
    manifest: 2,
    kind: "module",
    id,
    name: title,
    version: "0.1.0",
    description: `${title}, a module of the tool.`,
    license: "MIT",
    icon: "assets/icon.png",
    targets: ["nestjs"],
    permissions: { routes: [`GET ${route}`] },
    docs: { readme: "README.md" },
    engines: { plan: "1" },
  };
  const write = async (path: string, text: string) => {
    await mkdir(join(folder, path, ".."), { recursive: true });
    await writeFile(join(folder, path), text);
  };
  await write("extension.json", `${JSON.stringify(manifest, null, 2)}\n`);
  await write(
    "extension.ts",
    `import { defineExtension } from "@repo/extension-sdk";

export default defineExtension({
  id: ${JSON.stringify(id)},
  name: ${JSON.stringify(title)},
  version: "0.1.0",
  targets: ["nestjs"],
  exclude: ["**/*.test.ts"],
});
`,
  );
  await write(
    "src/hello.route.ts",
    `import { defineRoute } from "@repo/extension-sdk";

export default defineRoute({
  method: "GET",
  path: ${JSON.stringify(route)},
  summary: "Says hello",
  access: "public",
  handle: () => ({ status: 200, body: { text: "Hello" } }),
});
`,
  );
  await write(
    "README.md",
    `# ${title}\n\nWhat it brings, its settings, and how it is made.\n\nAdd a 256 × 256 PNG at assets/icon.png, then run \`neithly-studio extension build\` and \`neithly-studio extension check\`.\n`,
  );
  return buildExtension(folder);
}
