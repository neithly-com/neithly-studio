import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const first = (folder: string, accept: (name: string) => boolean) =>
  readdirSync(folder)
    .filter(accept)
    .map((name) => join(folder, name))[0];

/**
 * The application that `electron-builder` unpacked, before it made the installer: what an
 * installer would put on the disk, started as it is. The folder and the file are named by the
 * system, so they are found, not spelled: the only program of the folder that is not the
 * uninstaller or a helper.
 */
export function packagedExecutable(): string {
  const release = join(import.meta.dirname, "..", "release");
  let found: string | undefined;
  if (process.platform === "linux") {
    found = join(release, "linux-unpacked", "neithly-studio");
  } else if (process.platform === "win32") {
    const folder = join(release, "win-unpacked");
    found = existsSync(folder)
      ? first(folder, (name) => name.endsWith(".exe") && !/^uninstall/i.test(name))
      : undefined;
  } else {
    const folder = readdirSync(release).find((name) => name.startsWith("mac"));
    const bundle = folder && first(join(release, folder), (name) => name.endsWith(".app"));
    const macos = bundle && join(bundle, "Contents", "MacOS");
    found = macos && existsSync(macos) ? first(macos, () => true) : undefined;
  }
  if (!found || !existsSync(found)) {
    throw new Error(`No packaged application in ${release}: run pnpm dist first.`);
  }
  return found;
}
