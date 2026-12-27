import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { InstalledExtension } from "@repo/extensions/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drawingOf, drawnStarts, MAX_DRAWN_KB } from "./drawn-starts";

// What the preview draws of the workflows of an extension, read from its files and never run:
// the steps when all was understood, else null.

const workflow = (run: string) =>
  `import { workflow } from "@repo/extension-sdk";\n\nexport default workflow("Thank", { every: "day" }, ${run});\n`;

let folder = "";
const stored = (): InstalledExtension => ({ folder }) as InstalledExtension;
const warn = vi.fn<(message: string) => void>();

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "drawn-"));
  mkdirSync(join(folder, "src"));
  warn.mockReset();
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const write = (file: string, text: string) => writeFileSync(join(folder, file), text);

describe("the drawing of a workflow of an extension", () => {
  it("is its steps when the reader understood all of its code", () => {
    write(
      "src/thank.workflow.ts",
      workflow(`async ({ step }) => {\n  await step("Send", () => 1);\n}`),
    );
    expect(drawingOf(stored(), "src/thank.workflow.ts", warn)).toEqual([
      { kind: "step", label: "Send" },
    ]);
  });

  it("is null when a statement is not understood: the workflow is named, never half drawn", () => {
    write(
      "src/thank.workflow.ts",
      workflow(
        `async ({ step }) => {\n  const total = compute();\n  await step("Send", () => total);\n}`,
      ),
    );
    expect(drawingOf(stored(), "src/thank.workflow.ts", warn)).toBeNull();
  });

  it("is null for a file that is missing", () => {
    expect(drawingOf(stored(), "src/none.workflow.ts", warn)).toBeNull();
  });

  it("is null for a file larger than the limit", () => {
    write(
      "src/thank.workflow.ts",
      `${workflow("async () => {}")}// ${"x".repeat(MAX_DRAWN_KB * 1024)}\n`,
    );
    expect(drawingOf(stored(), "src/thank.workflow.ts", warn)).toBeNull();
  });

  it("is null, with a warning, for a file that cannot be read at all", () => {
    mkdirSync(join(folder, "src/folder.workflow.ts"));
    expect(drawingOf(stored(), "src/folder.workflow.ts", warn)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });

  it("is null for a file the reader cannot make a workflow of, without a warning", () => {
    write("src/thank.workflow.ts", "this is not (valid code {{{");
    expect(drawingOf(stored(), "src/thank.workflow.ts", warn)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("the starts drawn for the preview", () => {
  it("give each workflow its drawing, those of two extensions apart", () => {
    write("src/thank.workflow.ts", workflow(`async ({ sleep }) => {\n  await sleep("7d");\n}`));
    const written = [
      {
        plan: {
          operations: [
            {
              op: "workflow" as const,
              file: "src/thank.workflow.ts",
              label: "Thank",
              every: "day" as const,
            },
            {
              op: "workflow" as const,
              file: "src/lost.workflow.ts",
              label: "Lost",
              every: "day" as const,
            },
          ],
        },
        extension: null,
        stored: stored(),
      },
    ];
    const { workflows } = drawnStarts(written, warn);
    expect(workflows.map(({ file, drawn }) => [file, drawn])).toEqual([
      ["src/thank.workflow.ts", [{ kind: "sleep", duration: "7d" }]],
      ["src/lost.workflow.ts", null],
    ]);
  });
});
