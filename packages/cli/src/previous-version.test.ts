import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { run } from "./main";

const output = () => {
  const io = {
    text: "",
    out: (t: string) => (io.text += t),
    err: (t: string) => (io.text += t),
  };
  return io;
};

it("compares the events and the workflows with those of the version before in git", async () => {
  const root = await mkdtemp(join(tmpdir(), "neithly-studio-version-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "stripe");
  await run(["extension", "init", folder, "--id", "alice/stripe"], {}, output());
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", "-C", folder, ...args]);
  const event = (field: string) =>
    `import { event } from "@neithly-com/sdk";\nimport { z } from "zod";\nexport default event("Paid", { orderId: ${field} });\n`;
  const workflow = (step: string) =>
    `import { workflow } from "@neithly-com/sdk";\nimport paid from "./paid.event";\nexport default workflow("Thank", { on: paid }, async ({ step }) => { await step("${step}", () => 1); });\n`;
  const write = async (field: string, step: string) => {
    await writeFile(join(folder, "src", "paid.event.ts"), event(field));
    await writeFile(join(folder, "src", "thank.workflow.ts"), workflow(step));
  };
  await write("z.string()", "Send the receipt");
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "first");

  const module = join(folder, "extension.ts");
  await writeFile(module, (await readFile(module, "utf8")).replace("0.1.0", "0.2.0"));
  await write("z.number()", "Email it");
  await run(["extension", "build", folder], {}, output());

  const io = output();
  expect(await run(["extension", "check", folder], {}, io)).toBe(1);
  expect(io.text).toContain("✗ src/paid.event.ts: it changes orderId since the version before");
  expect(io.text).toContain(`{ key: "send-the-receipt" }`);
});
