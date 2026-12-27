import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The folder of the tool in a home: `.neithly-studio`, or the one before the rename where only
 * that one exists, so that a developer's projects stay where they are.
 */
export function toolHome(home: string) {
  const current = join(home, ".neithly-studio");
  const OLD_home = join(home, ".nocode-platform");
  return !existsSync(current) && existsSync(OLD_home) ? OLD_home : current;
}

/**
 * Where the extensions imported into the instance go when EXTENSIONS_DIR says nothing, for the API
 * and the executor alike: out of any repository, beside the projects; /data/extensions in the image.
 */
export function defaultExtensionsDir(home: string = homedir()) {
  return join(toolHome(home), "extensions");
}
