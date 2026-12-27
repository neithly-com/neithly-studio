import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { BranchChanges } from "#src/extensions/branch-changes";
import type { DraftsService } from "#src/projects/branches/drafts.service";
import { ExecutorError } from "#src/projects/repository/executor-client";
import type { RepositoryService } from "#src/projects/repository/repository.service";

// A formatter that moves lines, as the project's does: double quotes, no space at the end of a line.
const format = (content: string) => content.replaceAll("'", '"').replaceAll(/[ \t]+$/gm, "");

function changes({
  ignored = [],
  formatOf = async (content: string) => format(content),
}: { ignored?: string[]; formatOf?: (content: string) => Promise<string> } = {}) {
  const repositories = {
    formatSettings: async () => ({ options: {}, ignored }),
    format: async (_: string, body: { content: string }) => ({
      content: await formatOf(body.content),
    }),
  };
  return new BranchChanges(
    repositories as unknown as RepositoryService,
    {} as unknown as DraftsService,
  );
}

/** What the executor does: git's merge of the three texts, with conflict marks where they meet. */
function merge({ ours, ancestor, theirs }: { ours: string; ancestor: string; theirs: string }) {
  const dir = mkdtempSync(join(tmpdir(), "merge-"));
  try {
    for (const [name, text] of Object.entries({ ours, ancestor, theirs })) {
      writeFileSync(join(dir, name), text);
    }
    let conflicts = 0;
    try {
      execFileSync("git", ["merge-file", "ours", "ancestor", "theirs"], { cwd: dir });
    } catch (error) {
      conflicts = (error as { status: number }).status;
    }
    return { content: readFileSync(join(dir, "ours"), "utf8"), conflicts };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The update of a file, as the API makes it: both versions formatted, then merged. */
async function update(
  version: ReturnType<typeof changes>,
  texts: { ours: string; ancestor: string; theirs: string },
  path = "packages/alice--hello/src/hello.route.ts",
) {
  const formatted = await version.formatForMerge("p", "main", { path, ...texts });
  return merge({ ours: texts.ours, ancestor: formatted.ancestor, theirs: formatted.theirs });
}

const ANCESTOR = "import { a } from 'x';\nexport const one = 1;   \nexport const two = 2;\n";
const THEIRS = "import { a } from 'x';\nexport const one = 1;   \nexport const two = 3;\n";
// What the project holds once the tool committed the first version through its formatter.
const OURS = format(ANCESTOR);

describe("the versions of an update are formatted like the file of the project", () => {
  it("takes the new version for a file nobody touched, which the formatter had changed", async () => {
    // As the versions are written, the formatter's changes make this a conflict.
    expect(merge({ ours: OURS, ancestor: ANCESTOR, theirs: THEIRS }).conflicts).toBe(1);
    const result = await update(changes(), { ours: OURS, ancestor: ANCESTOR, theirs: THEIRS });
    expect(result).toEqual({ content: format(THEIRS), conflicts: 0 });
  });

  it("keeps a change of the person elsewhere in the file, and takes the update's", async () => {
    const ours = `// mine\n${OURS}`;
    const theirs = `${THEIRS}export const three = 3;\n`;
    const result = await update(changes(), { ours, ancestor: ANCESTOR, theirs });
    expect(result.conflicts).toBe(0);
    expect(result.content.startsWith("// mine\n")).toBe(true);
    expect(result.content).toContain("export const two = 3;");
    expect(result.content).toContain("export const three = 3;");
  });

  it("leaves a real conflict a conflict, with the person's line in it", async () => {
    const ours = OURS.replace("two = 2", "two = 9");
    const result = await update(changes(), { ours, ancestor: ANCESTOR, theirs: THEIRS });
    expect(result.conflicts).toBe(1);
    expect(result.content).toContain("two = 9");
    expect(result.content).toContain("two = 3");
    expect(result.content).toContain("<<<<<<<");
  });

  it("covers every kind of file the tool formats, JSON screens and Markdown included", async () => {
    const ancestor = "{'a':1,   \n'b':2}\n";
    const theirs = "{'a':1,   \n'b':3}\n";
    for (const path of ["packages/alice--hello/screens/x.screen.json", "README.md"]) {
      const result = await update(changes(), { ours: format(ancestor), ancestor, theirs }, path);
      expect(result).toEqual({ content: format(theirs), conflicts: 0 });
    }
  });

  it("goes on as before, with no formatting, when the formatter refuses a version", async () => {
    const refusing = changes({
      formatOf: async (content) => {
        if (content === THEIRS) throw new ExecutorError(400, "unformatted", "syntax");
        return format(content);
      },
    });
    const merge = { path: "a.ts", ours: OURS, ancestor: ANCESTOR, theirs: THEIRS };
    // Neither version is formatted: one formatted and not the other would compare unlike texts.
    expect(await refusing.formatForMerge("p", "main", merge)).toEqual(merge);
  });

  it("goes on as before when the executor fails", async () => {
    const down = changes({
      formatOf: async () => {
        throw new ExecutorError(503, "executor_unavailable", "down");
      },
    });
    const merge = { path: "a.ts", ours: OURS, ancestor: ANCESTOR, theirs: THEIRS };
    expect(await down.formatForMerge("p", "main", merge)).toEqual(merge);
  });

  it("leaves alone a file that is not code, and one the project's formatter ignores", async () => {
    const notCode = { path: "notes.txt", ours: OURS, ancestor: ANCESTOR, theirs: THEIRS };
    expect(await changes().formatForMerge("p", "main", notCode)).toEqual(notCode);
    const ignored = { ...notCode, path: "packages/db/migrations/0001.ts" };
    expect(
      await changes({ ignored: ["packages/db/migrations"] }).formatForMerge("p", "main", ignored),
    ).toEqual(ignored);
  });

  it("does not touch the person's file: with other options their file is not the formatted old version", async () => {
    // A project whose formatter was changed since: its file differs from the old version formatted
    // now, so the merge is as before (a conflict where the update meets what the person has).
    const ours = ANCESTOR.replace("two = 2", "two = 2; // old style  ");
    const result = await update(changes(), { ours, ancestor: ANCESTOR, theirs: THEIRS });
    expect(result.conflicts).toBe(1);
    expect(result.content).toContain("two = 2; // old style");
  });
});
