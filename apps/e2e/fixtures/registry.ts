import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { OFFICIAL_ARCHIVE } from "#fixtures/official-extensions";
import { GITHUB_ORIGIN } from "#fixtures/servers";

// The registry of official extensions of the e2e. The tool draws the screens of an extension only
// when a signed registry vouches for them: the tests sign one with the owner's command
// (scripts/registry.ts),
// with a key of their own made at each run, which the API of the e2e trusts and no other does.

const SCRIPT = join(import.meta.dirname, "..", "..", "..", "scripts", "registry.ts");
const FOLDER = join(import.meta.dirname, "..", ".extensions", "registry");
const KEY_FILE = join(FOLDER, "key");
/** What the API reads at each request (`EXTENSION_REGISTRY_FILE`). */
export const REGISTRY_FILE = join(FOLDER, "registry.json");

const registry = (...args: string[]) =>
  execFileSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

/** A new key pair, and no registry yet: gives the public key (`EXTENSION_REGISTRY_KEY`). */
export function newRegistryKey() {
  rmSync(FOLDER, { recursive: true, force: true });
  mkdirSync(FOLDER, { recursive: true });
  registry("key", "--out", KEY_FILE);
  return registry("public", "--key", KEY_FILE).trim();
}

/**
 * Signs the screens of these modules of the official extensions, as their repository holds them at
 * the pinned commit, and puts the registry where the API reads it.
 */
export async function vouchFor(modules: readonly string[]) {
  const response = await fetch(`${GITHUB_ORIGIN}${OFFICIAL_ARCHIVE}`);
  if (!response.ok) {
    throw new Error(`The official extensions are not read: ${await response.text()}`);
  }
  const sources = mkdtempSync(join(tmpdir(), "e2e-extensions-"));
  try {
    const archive = join(sources, "archive.tar.gz");
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
    const files = join(sources, "files");
    mkdirSync(files);
    execFileSync("tar", ["-xzf", archive, "-C", files, "--strip-components=1"]);
    // Moved into place whole: the API never reads half a registry.
    const ready = `${REGISTRY_FILE}.${process.pid}.tmp`;
    registry(
      "sign",
      "--key",
      KEY_FILE,
      "--out",
      ready,
      "--days",
      "1",
      ...modules.flatMap((name) => {
        const folder = join(files, "modules", name);
        const { version } = JSON.parse(readFileSync(join(folder, "extension.json"), "utf8")) as {
          version: string;
        };
        return ["--add", `neithly-com--${name}@${version}=${folder}`];
      }),
    );
    renameSync(ready, REGISTRY_FILE);
  } finally {
    rmSync(sources, { recursive: true, force: true });
  }
}
