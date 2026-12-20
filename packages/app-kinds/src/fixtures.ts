import { fileURLToPath } from "node:url";

/**
 * A folder of extensions as an import leaves them, for the tests of the servers: FastAPI, with a
 * small model. The tool ships no extension (ADR 0036); the real ones live in
 * neithly-com/nocode-platform-extensions.
 */
export const FIXTURE_EXTENSIONS = fileURLToPath(new URL("../fixtures/extensions", import.meta.url));
