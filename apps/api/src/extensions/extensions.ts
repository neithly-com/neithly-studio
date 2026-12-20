import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where the extensions imported into the instance go when EXTENSIONS_DIR says nothing: out of any
 * repository, beside the projects of the executor; /data/extensions in the image.
 */
export function defaultExtensionsDir(home: string = homedir()) {
  return join(home, ".nocode-platform", "extensions");
}
