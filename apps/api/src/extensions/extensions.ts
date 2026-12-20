import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The extensions the tool ships with (ADR 0032), which the bundled API ships next to itself
 * (rspack.config.ts). From the sources, those of `@repo/app-kinds`.
 */
export const SHIPPED_EXTENSIONS = existsSync(join(import.meta.dirname, "extensions"))
  ? join(import.meta.dirname, "extensions")
  : fileURLToPath(new URL("../extensions", import.meta.resolve("@repo/app-kinds")));

/**
 * Where the extensions imported into the instance go when EXTENSIONS_DIR says nothing: out of any
 * repository, beside the projects of the executor; /data/extensions in the image.
 */
export function defaultExtensionsDir(home: string = homedir()) {
  return join(home, ".nocode-platform", "extensions");
}
