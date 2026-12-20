import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { parseAddress } from "#src/address";

export interface Settings {
  /** The origin of the tool the window shows. */
  address?: string;
}

/** What was saved, or nothing: a missing, torn or hand-edited file must not stop the app. */
export function readSettings(file: string): Settings {
  try {
    const data: unknown = JSON.parse(readFileSync(file, "utf8"));
    const address =
      typeof data === "object" &&
      data !== null &&
      "address" in data &&
      typeof data.address === "string"
        ? parseAddress(data.address)
        : undefined;
    return address ? { address } : {};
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
