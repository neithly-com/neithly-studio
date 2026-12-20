import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { type AppKind, kindOfManifest } from "@repo/extensions";

/** How Dev runs an application: what its kind says (ADR 0032). */
export type AppRun = NonNullable<AppKind["run"]>;

/**
 * How Dev runs the application of `folder`, an `apps/<id>` of the project, by its kind among
 * `kinds`: the built-in ones and those of the extensions installed. Undefined when its kind is not
 * known (an extension removed, a manifest that does not read) or does not run: Dev does not guess,
 * it leaves the application out and says so.
 */
export async function runOf(
  folder: string,
  kinds: readonly AppKind[],
): Promise<AppRun | undefined> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(join(folder, "package.json"), "utf8"));
  } catch {
    return undefined;
  }
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    return undefined;
  }
  return kindOfManifest(manifest as Record<string, unknown>, kinds)?.run;
}

/**
 * A command of a kind as the executor starts it: `node` is its own Node, the version of the tool,
 * which the projects ask for too; on Linux under `nice`, below the tool's own processes.
 */
export function spawnOf(command: readonly string[], linux: boolean) {
  const [program, ...args] = command;
  if (program === undefined) throw new Error("A command of a kind names its program");
  const bin = program === "node" ? process.execPath : program;
  return linux ? { command: "nice", args: ["-n", "10", bin, ...args] } : { command: bin, args };
}
