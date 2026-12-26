import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ExtensionRestoreService } from "#src/projects/branches/extension-restore.service";
import { ExecutorError } from "#src/projects/repository/executor-client";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const SCREEN = '{"ui":1}\n';
const EN = '{"title":"Hi"}\n';

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function service({
  reason = "modified" as "modified" | "unknown",
  copy = { "screens/a.screen.json": SCREEN, "locales/en.json": EN } as Record<string, string>,
  signed = { "screens/a.screen.json": sha(SCREEN), "locales/en.json": sha(EN) } as Record<
    string,
    string
  > | null,
  held = true,
  onBranch = ["packages/hello/screens/a.screen.json", "packages/hello/screens/b.screen.json"],
} = {}) {
  const folder = mkdtempSync(join(tmpdir(), "restore-"));
  folders.push(folder);
  for (const [path, text] of Object.entries(copy)) {
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  const writeFile = vi.fn(async () => ({}));
  const deleteFile = vi.fn(async () => ({}));
  const subject = new ExtensionRestoreService(
    {
      of: async () => ({ hidden: [{ extension: "hello", reason, version: "1.0.0" }] }),
      officialFiles: async () => signed ?? undefined,
    } as never,
    { writeFile, pathsOf: async () => onBranch } as never,
    { list: async () => ({ drafts: [] }), deleteFile } as never,
    {
      read: () => ({
        extensions: held ? [{ extension: { key: "hello", version: "1.0.0" }, folder }] : [],
      }),
    } as never,
  );
  return { subject, writeFile, deleteFile };
}

const body = { branch: "dev", extension: "hello" };

describe("restoring the official version of an extension", () => {
  it("writes the signed files as changes and deletes the extra ones", async () => {
    const { subject, writeFile, deleteFile } = service();
    const result = await subject.restore("p", body);
    expect(result.written).toEqual([
      "packages/hello/screens/a.screen.json",
      "packages/hello/locales/en.json",
    ]);
    expect(writeFile).toHaveBeenCalledTimes(2);
    expect(result.deleted).toEqual(["packages/hello/screens/b.screen.json"]);
    expect(deleteFile).toHaveBeenCalledWith("p", {
      branch: "dev",
      path: "packages/hello/screens/b.screen.json",
      rewrites: [],
      deletes: [],
    });
  });

  it("refuses a copy that is not what the registry signs, and writes nothing", async () => {
    const { subject, writeFile } = service({
      copy: { "screens/a.screen.json": "{}", "locales/en.json": EN },
    });
    await expect(subject.restore("p", body)).rejects.toBeInstanceOf(ExecutorError);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses when the tool holds no copy of that version, or the registry does not know it", async () => {
    await expect(service({ held: false }).subject.restore("p", body)).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(service({ signed: null }).subject.restore("p", body)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("restores nothing for an extension that is not official at all", async () => {
    const { subject, writeFile } = service({ reason: "unknown" });
    await expect(subject.restore("p", body)).rejects.toMatchObject({ statusCode: 404 });
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("never reads a file outside the copy it holds", async () => {
    const { subject, writeFile } = service({ signed: { "../../etc/passwd": sha("x") } });
    await expect(subject.restore("p", body)).rejects.toMatchObject({ statusCode: 400 });
    expect(writeFile).not.toHaveBeenCalled();
  });
});
