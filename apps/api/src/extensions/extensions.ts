import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where the extensions imported into the instance go when EXTENSIONS_DIR says nothing: out of any
 * repository, beside the projects of the executor; /data/extensions in the image.
 */
export function defaultExtensionsDir(home: string = homedir()) {
  const current = join(home, ".neithly-studio");
  // The folder before the rename, where only that one exists, as the executor does.
  const OLD_home = join(home, ".nocode-platform");
  return join(!existsSync(current) && existsSync(OLD_home) ? OLD_home : current, "extensions");
}
