import { readdir, readFile } from "node:fs/promises";

/** The system users the executor makes, one per project. */
const PROJECT_USER = /^p_[0-9a-f]{24}$/;

/** The uids of the users of the projects, as `/etc/passwd` has them now. */
export function projectUids(users: ReadonlyMap<string, { uid: number }>) {
  return new Set(
    [...users].flatMap(([name, { uid }]) => (PROJECT_USER.test(name) && uid !== 0 ? [uid] : [])),
  );
}

/** Kills every process of one of `uids`, and says how many it killed. */
async function killOnce(uids: ReadonlySet<number>) {
  let killed = 0;
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const status = await readFile(`/proc/${entry}/status`, "utf8");
      if (!uids.has(Number(/^Uid:\s+(\d+)/m.exec(status)?.[1]))) continue;
      process.kill(Number(entry), "SIGKILL");
      killed += 1;
    } catch {
      // Gone in between.
    }
  }
  return killed;
}

/** Again until none is left: what a process starts while the others die goes in the next round. */
export async function killAllOf(uids: ReadonlySet<number>, kill = killOnce) {
  if (uids.size === 0) return;
  for (let round = 0; round < 20; round += 1) {
    if ((await kill(uids)) === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
