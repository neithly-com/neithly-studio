// Node alone does not read the sources of the packages, whose imports have no extension: Vite,
// which the tests use, does.
import { runnerImport } from "vite";

await runnerImport("./src/seed-cli.ts", { logLevel: "error" });
