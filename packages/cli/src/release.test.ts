import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { run } from "./main";

const output = () => {
  const io = {
    text: "",
    errors: "",
    out: (t: string) => (io.text += t),
    err: (t: string) => (io.errors += t),
  };
  return io;
};

it("compares the extension with its last release, by the tag of its repository", async () => {
  const root = await mkdtemp(join(tmpdir(), "neithly-studio-release-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "stripe");
  await run(["extension", "init", folder, "--id", "alice/stripe"], {}, output());
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", "-C", folder, ...args]);
  const paid = join(folder, "src", "paid.event.ts");
  const thank = join(folder, "src", "thank.workflow.ts");
  const event = (field: string) =>
    `import { event } from "@neithly-com/sdk";\nimport { z } from "zod";\nexport default event("Paid", { orderId: ${field} });\n`;
  const workflow = (step: string) =>
    `import { workflow } from "@neithly-com/sdk";\nimport paid from "./paid.event";\nexport default workflow("Thank", { on: paid }, async ({ step }) => { await step("${step}", () => 1); });\n`;
  await writeFile(paid, event("z.string()"));
  await writeFile(thank, workflow("Send the receipt"));
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  git("tag", "stripe@1.0.0");
  await writeFile(paid, event("z.number()"));
  await writeFile(thank, workflow("Email it"));

  const io = output();
  expect(await run(["extension", "check", folder, "--since", "stripe@1.0.0"], {}, io)).toBe(1);
  expect(io.text).toContain("✗ src/paid.event.ts: it changes orderId since the last release");
  expect(io.text).toContain(`{ key: "send-the-receipt" }`);
  for (const since of ["stripe@0.9.0", "--output=x"]) {
    const wrong = output();
    const args = ["extension", "check", folder, `--since=${since}`];
    expect(await run(args, {}, wrong)).toBe(2);
    expect(wrong.errors).toContain(`${since} cannot be read in the git repository`);
  }
  expect(await run(["extension", "build", folder, "--since", "x"], {}, output())).toBe(2);
});
