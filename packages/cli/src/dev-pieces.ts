import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";

import { type Loaded, load, planOf, required } from "#src/dev-load";

/**
 * What the test project holds besides an API, from what the extension and those it requires bring:
 * the pieces of the generator, given when the project is made and never added later.
 */
export type TestPiece = "database" | "engine";

/** The operations of a plan that the workflow engine of the project runs (ADR 0097). */
const ENGINE_OPERATIONS: ReadonlySet<string> = new Set(["event", "workflow", "call"]);

/** The folder of the project that tells whether it was made with a piece. */
const FOLDERS: Record<TestPiece, string> = {
  database: "packages/db",
  engine: "packages/workflow",
};

/** The pieces the extensions need: the engine writes its runs in the database, so it brings it. */
export function piecesOf(
  main: Loaded,
  others: readonly Loaded[],
  settings: readonly string[],
): readonly TestPiece[] {
  const operations = [main, ...others].flatMap(
    (loaded) => planOf(loaded, loaded === main ? settings : []).plan?.operations ?? [],
  );
  if (operations.some(({ op }) => ENGINE_OPERATIONS.has(op))) return ["engine", "database"];
  return operations.some(({ op }) => op === "table") ? ["database"] : [];
}

/** The pieces a project was made with: it runs on them, even once the extension needs them no more. */
export const piecesIn = (project: string): readonly TestPiece[] =>
  (["engine", "database"] as const).filter((piece) => existsSync(join(project, FOLDERS[piece])));

/** Why a project already made cannot take the extensions, if it lacks one of the pieces. */
export function lackingPiece(project: string, base: string, pieces: readonly TestPiece[]) {
  const has = piecesIn(project);
  const lacks = pieces.find((piece) => !has.includes(piece));
  if (lacks === undefined) return undefined;
  const had = lacks === "engine" ? "an event or a workflow" : "tables";
  return `The test project was made before this extension had ${had}: delete ${base} and run the command again`;
}

/** Where the engine finds its queue unless `VALKEY_URL` says otherwise, as in every project. */
const VALKEY_URL = "redis://localhost:6379/0";

/** Whether something listens at the address of a Valkey. */
function listens(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const { hostname, port } = new URL(url);
    // An IPv6 address is in brackets in a URL only.
    const host = hostname.replace(/^\[|\]$/g, "");
    const socket = connect({ host, port: Number(port || 6379), timeout: 2000 });
    const end = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.once("connect", () => end(true));
    socket.once("timeout", () => end(false));
    // Refused, or no such host: nothing there, which is the answer asked for.
    socket.once("error", () => end(false));
  });
}

/**
 * What the API of the test project reads to reach its Valkey, or why it could not start: with no
 * engine it needs none. `check` builds the project and starts nothing, so it never asks.
 */
export async function queueOf(
  folder: string,
  project: string,
  given: { with: readonly string[]; settings: readonly string[] },
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<{ env: Record<string, string> } | { problem: string }> {
  const main = await load(folder);
  const pieces = piecesOf(main, await required(main, given.with), given.settings);
  if (![...pieces, ...piecesIn(project)].includes("engine")) return { env: {} };
  const url = env.VALKEY_URL || VALKEY_URL;
  if (!URL.canParse(url)) return { problem: "VALKEY_URL is not an address" };
  if (!(await listens(url))) {
    // The host only: the address may hold a password.
    return {
      problem: `The events and the workflows of the test project need a Valkey, and none answers at ${new URL(url).host}. Start one (docker run --rm -p 127.0.0.1:6379:6379 valkey/valkey:9), or give its address in VALKEY_URL`,
    };
  }
  // A Valkey may be shared with other projects of the machine: the jobs of this one are its own.
  const key = createHash("sha1").update(folder).digest("hex").slice(0, 12);
  return { env: { VALKEY_URL: url, VALKEY_PREFIX: env.VALKEY_PREFIX || `extension-dev-${key}` } };
}
