import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Logger } from "@nestjs/common";
import { APP_KINDS, type AppKind } from "@repo/app-kinds";
import { withExtensions } from "@repo/app-kinds/extension";

/**
 * The extensions the tool ships with (ADR 0032), which the bundled API ships next to itself
 * (rspack.config.ts). From the sources, those of `@repo/app-kinds`.
 */
export const SHIPPED_EXTENSIONS = existsSync(join(import.meta.dirname, "extensions"))
  ? join(import.meta.dirname, "extensions")
  : fileURLToPath(new URL("../extensions", import.meta.resolve("@repo/app-kinds")));

/** The kinds the API knows, built-in and from its extensions, and the model of each it can make. */
export interface InstalledKinds {
  kinds: readonly AppKind[];
  /** The folder a new application of the kind is made from, by its id: extensions only. */
  models: ReadonlyMap<string, string>;
}

/**
 * Reads each folder of `dir` that holds an `extension.json`. One that cannot be read or does not
 * parse is left out and logged: the API starts without it rather than not at all.
 */
export function readExtensions(dir: string): InstalledKinds {
  const logger = new Logger("Extensions");
  const read: { folder: string; manifest: unknown }[] = [];
  const folders = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    : [];
  for (const { name } of folders) {
    const file = join(dir, name, "extension.json");
    if (!existsSync(file)) continue;
    try {
      read.push({ folder: name, manifest: JSON.parse(readFileSync(file, "utf8")) });
    } catch (error) {
      logger.warn(`The extension in ${name} is left out: ${(error as Error).message}`);
    }
  }
  const { kinds, added, problems } = withExtensions(APP_KINDS, read);
  for (const { folder, problem } of problems) {
    logger.warn(`The extension in ${folder} is left out: ${problem}`);
  }
  const models = new Map(
    added.flatMap(({ folder, kind }) => {
      const model = join(dir, folder, "model");
      return existsSync(model) ? [[kind.id, model] as const] : [];
    }),
  );
  return { kinds, models };
}

/** What this API knows, read once as it starts. */
export const INSTALLED_KINDS = readExtensions(SHIPPED_EXTENSIONS);
