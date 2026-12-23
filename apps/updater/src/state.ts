import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** What an update leaves on the disk for the next one, or for the updater started again. */
export interface State {
  /** The id of the container an update is replacing: there while the update is not over. */
  replacing?: string | undefined;
  /** The backup made by the update that is not over. */
  backup?: string | undefined;
  /** The backup made before a version that failed: not removed until an update goes through. */
  keep?: string | undefined;
}

export interface StateStore {
  read(): Promise<State>;
  write(state: State): Promise<void>;
}

/** The state in `update.json`, beside the backups: the only folder of the updater that stays. */
export function stateIn(directory: string): StateStore {
  const path = join(directory, "update.json");
  return {
    async read() {
      try {
        return JSON.parse(await readFile(path, "utf8")) as State;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw error;
      }
    },
    async write(state) {
      await mkdir(directory, { recursive: true });
      // Written aside, then put in place: a stop halfway leaves the old file whole.
      const next = `${path}.next`;
      await writeFile(next, `${JSON.stringify(state)}\n`, { mode: 0o600, flush: true });
      await rename(next, path);
    },
  };
}
