import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Logger } from "@nestjs/common";
import { APP_KINDS, type AppKind } from "@repo/app-kinds";
import { withExtensions } from "@repo/app-kinds/extension";

/**
 * The extensions the tool ships with (ADR 0032), which the bundled executor ships next to itself
 * (rspack.config.ts). From the sources, those of `@repo/app-kinds`. The API reads the same ones.
 */
const SHIPPED_EXTENSIONS = existsSync(join(import.meta.dirname, "extensions"))
  ? join(import.meta.dirname, "extensions")
  : fileURLToPath(new URL("../extensions", import.meta.resolve("@repo/app-kinds")));

/**
 * The kinds Dev can run: the built-in ones and those of each folder of `dir` that holds a valid
 * `extension.json`. One that is not is left out and logged.
 */
export function readKinds(dir: string): readonly AppKind[] {
  const logger = new Logger("Extensions");
  const read = (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [])
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "extension.json")))
    .flatMap(({ name }) => {
      try {
        const text = readFileSync(join(dir, name, "extension.json"), "utf8");
        return [{ folder: name, manifest: JSON.parse(text) as unknown }];
      } catch (error) {
        logger.warn(`The extension in ${name} is left out: ${(error as Error).message}`);
        return [];
      }
    });
  const { kinds, problems } = withExtensions(APP_KINDS, read);
  for (const { folder, problem } of problems) {
    logger.warn(`The extension in ${folder} is left out: ${problem}`);
  }
  return kinds;
}

/** The kinds this executor knows, read once as it starts. */
export const INSTALLED_KINDS = readKinds(SHIPPED_EXTENSIONS);
