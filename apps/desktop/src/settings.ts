import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { parseAddress } from "#src/address";

export interface Settings {
  /** The origin of the tool the window shows. */
  address?: string;
  /** The clone of each project (by its id in the tool) that Local runs from, chosen by the user. */
  folders?: Record<string, string>;
}

/** What was saved, or nothing: a missing, torn or hand-edited file must not stop the app. */
export function readSettings(file: string): Settings {
  try {
    const data: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof data !== "object" || data === null) return {};
    const settings: Settings = {};
    const address =
      "address" in data && typeof data.address === "string"
        ? parseAddress(data.address)
        : undefined;
    if (address) settings.address = address;
    if ("folders" in data && typeof data.folders === "object" && data.folders !== null) {
      const folders = Object.entries(data.folders).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "",
      );
      if (folders.length > 0) settings.folders = Object.fromEntries(folders);
    }
    return settings;
  } catch {
    return {};
  }
}

/** Written beside, then renamed: a crash leaves the old file, never half of the new one. */
export function writeSettings(file: string, settings: Settings): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`);
  renameSync(temporary, file);
}

/**
 * Takes over the settings the app kept under its name before the rename to Neithly Studio, where
 * it has none yet: the address of the tool and the folders of Local are not asked again.
 */
export function adoptSettings(file: string, appData: string): void {
  if (existsSync(file)) return;
  const OLD_names = ["No-code platform", "@repo/desktop"];
  const before = OLD_names.map((name) => join(appData, name, "settings.json"));
  const found = before.find((each) => existsSync(each));
  if (found !== undefined) writeSettings(file, readSettings(found));
}
