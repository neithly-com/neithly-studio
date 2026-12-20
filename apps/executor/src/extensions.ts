import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Logger } from "@nestjs/common";
import { ExtensionStore } from "@repo/app-kinds/store";

/**
 * The extensions the tool ships with (ADR 0032), which the bundled executor ships next to itself
 * (rspack.config.ts). From the sources, those of `@repo/app-kinds`. The API reads the same ones.
 */
export const SHIPPED_EXTENSIONS = existsSync(join(import.meta.dirname, "extensions"))
  ? join(import.meta.dirname, "extensions")
  : fileURLToPath(new URL("../extensions", import.meta.resolve("@repo/app-kinds")));

/**
 * The extensions of the instance: those shipped, and those the API imports into `installed`,
 * read again as one comes or goes. One that is not valid is left out and logged.
 */
export function extensionStore(installed: string) {
  const logger = new Logger("Extensions");
  return new ExtensionStore({ shipped: SHIPPED_EXTENSIONS, installed }, (message) =>
    logger.warn(message),
  );
}

/** The kinds of the extensions shipped, none imported: what runs a folder by default. */
export const SHIPPED_KINDS = () => extensionStore("").read().kinds;
