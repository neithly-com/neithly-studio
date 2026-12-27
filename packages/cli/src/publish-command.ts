import { createInterface } from "node:readline/promises";

import { type CheckInput, checkExtensionFully } from "#src/check-extension";
import { devAssets } from "#src/dev-assets";
import { spawnCommand } from "#src/dev-process";
import { publishExtension } from "#src/publish";

/** Asks a question on the terminal: only `y` or `yes` says yes. */
async function askOnTerminal(question: string) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await terminal.question(question)).trim());
  } finally {
    terminal.close();
  }
}

/** `neithly-studio extension publish [<folder>] [--yes] [--dry-run]`, with the real check, git and gh. */
export function runPublish(
  folder: string,
  flags: { yes: boolean; dryRun: boolean },
  io: { out: (text: string) => void; err: (text: string) => void },
  network: CheckInput["network"],
) {
  return publishExtension({
    folder,
    ...flags,
    command: spawnCommand,
    check: () =>
      checkExtensionFully({
        folder,
        with: [],
        settings: [],
        assets: devAssets(),
        command: spawnCommand,
        out: io.out,
        err: io.err,
        level: undefined,
        network,
      }),
    ask: askOnTerminal,
    out: io.out,
    err: io.err,
  });
}
