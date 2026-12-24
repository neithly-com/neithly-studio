import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { killProcessesIn } from "#src/dev/dev-process";

describe.skipIf(process.platform !== "linux")("killProcessesIn", () => {
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const exited = (child: ReturnType<typeof spawn>) =>
    new Promise<void>((resolve) => child.once("exit", () => resolve()));

  it("kills what runs below a folder, and nothing else (R1, without isolation)", async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "kill-in-")));
    const inside = join(root, "dev", "a", "apps", "api");
    const outside = join(root, "other");
    mkdirSync(inside, { recursive: true });
    mkdirSync(outside);
    const orphan = spawn("sleep", ["60"], { cwd: inside, stdio: "ignore" });
    const bystander = spawn("sleep", ["60"], { cwd: outside, stdio: "ignore" });
    try {
      const gone = exited(orphan);
      expect(await killProcessesIn(join(root, "dev"))).toBe(1);
      await gone;
      expect(alive(bystander.pid!)).toBe(true);
    } finally {
      orphan.kill("SIGKILL");
      bystander.kill("SIGKILL");
    }
  });
});
