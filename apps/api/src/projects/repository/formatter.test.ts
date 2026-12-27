import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { Formatter } from "./formatter";

it("formats a file once for the same path, text and settings, and one refused each time", async () => {
  const folder = mkdtempSync(join(tmpdir(), "format-worker-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  // Answers with the count of the files it was sent.
  const worker = join(folder, "worker.mjs");
  writeFileSync(
    worker,
    `let asked = 0;
process.on("message", ({ content }) => {
  asked += 1;
  process.send({ code: String(asked), errors: content === "refused" ? ["no"] : [] });
});
process.send({ ready: true });
`,
  );
  const formatter = new Formatter({ worker, timeout: 5000 });
  onTestFinished(() => formatter.onApplicationShutdown());
  const codeOf = async (...args: Parameters<Formatter["format"]>) =>
    (await formatter.format(...args)).code;

  expect(await codeOf("a.ts", "const a = 1", {})).toBe("1");
  expect(await codeOf("a.ts", "const a = 1", {})).toBe("1");
  expect(await codeOf("a.ts", "const a = 2", {})).toBe("2");
  expect(await codeOf("a.ts", "const a = 1", { semi: false })).toBe("3");
  expect(await codeOf("a.json", "const a = 1", {})).toBe("4");
  expect(await codeOf("b.ts", "refused", {})).toBe("5");
  expect(await codeOf("b.ts", "refused", {})).toBe("6");
});
