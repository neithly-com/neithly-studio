import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { runtimeFiles } from "@repo/extensions/runtime-files";

/**
 * The runtime of the extensions, which the bundled API ships next to itself (rspack.config.ts).
 * From the sources, as in the tests, the package itself.
 */
const BUNDLED_SDK = join(import.meta.dirname, "extension-sdk");
const sdkRoot = () =>
  existsSync(BUNDLED_SDK)
    ? BUNDLED_SDK
    : fileURLToPath(new URL("..", import.meta.resolve("@repo/extension-sdk")));

/** The files a project receives of the runtime this API ships. */
export const sdkFiles = () => runtimeFiles(sdkRoot());
