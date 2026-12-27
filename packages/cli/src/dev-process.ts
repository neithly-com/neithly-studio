import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Runs a program: whether it ended well and what it printed. `quiet` keeps the output for the
 * caller; else it goes to the terminal as it comes.
 */
export type Command = (
  program: string,
  args: readonly string[],
  cwd: string,
  options?: { quiet?: boolean },
) => Promise<{ ok: boolean; output: string }>;

/** Runs a program in a folder, its output shown or kept. */
export const spawnCommand: Command = (program, args, cwd, options) =>
  new Promise((resolve) => {
    const child = spawn(program, [...args], {
      cwd,
      stdio: options?.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let output = "";
    child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.once("error", (error) => resolve({ ok: false, output: error.message }));
    child.once("exit", (code) => resolve({ ok: code === 0, output }));
  });

/** Where a temporary copy of the base is made. */
export async function temporaryBase(files: Record<string, string>) {
  const path = await mkdtemp(join(tmpdir(), "neithly-base-"));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(path, name)), { recursive: true });
    await writeFile(join(path, name), content);
  }
  return { path, cleanup: () => rm(path, { recursive: true, force: true }) };
}

/** `name=value` as [name, value]: the value may hold more `=`, and may be missing. */
export function splitPair(pair: string): [string, string] {
  const at = pair.indexOf("=");
  return at < 0 ? [pair, ""] : [pair.slice(0, at), pair.slice(at + 1)];
}

/** What a thrown value says. */
export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
