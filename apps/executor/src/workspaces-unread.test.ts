import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { appEnv } from "#src/env";
import { newJob } from "#src/jobs";
import { CLOSE } from "#src/language-servers/language-server";
import { repositoryDir } from "#src/repository-home";
import { WorkspacesService } from "#src/workspaces.service";

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "unread-"));
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe("a workspace that cannot be read", () => {
  // Windows says ENOENT of a path under a plain file: the failure made here is a missing one there.
  it.skipIf(process.platform === "win32")(
    "says why a workspace that is there is not read, and nothing of one that is not",
    async () => {
      const workspaces = join(root, "unreadable");
      const service = new WorkspacesService(appEnv({ WORKSPACES_DIR: workspaces, ISOLATE: "off" }));
      const warn = vi.spyOn(service["logger"], "warn").mockImplementation(() => {});
      const id = randomUUID();
      const refused = { code: CLOSE.notFound, reason: "no_workspace" };
      await expect(service.startLanguageServer(id, "main")).rejects.toMatchObject(refused);
      expect(warn).not.toHaveBeenCalled();
      // A file where the repository should be: not a missing one, whoever runs the test.
      const repository = repositoryDir(workspaces, id);
      await mkdir(dirname(repository), { recursive: true });
      await writeFile(repository, "");
      await expect(service.startLanguageServer(id, "main")).rejects.toMatchObject(refused);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("ENOTDIR"));
    },
  );

  it("logs a branch that cannot be read when the editor asks for its packages", async () => {
    const service = new WorkspacesService(
      appEnv({ WORKSPACES_DIR: join(root, "unread-branch"), ISOLATE: "off" }),
    );
    const warn = vi.spyOn(service["logger"], "warn").mockImplementation(() => {});
    const id = randomUUID();
    await service.create(id, { defaultBranch: "main" });
    service["board"].add(id, {
      ...newJob("main", "install"),
      status: "passed",
      commit: "a".repeat(40),
      steps: [{ name: "install", status: "passed" }] as never,
    });
    const reading = vi.spyOn(service["locks"], "read");
    reading.mockRejectedValue(new Error("git was killed"));
    expect(await service["dependenciesOutdated"](id, "main")).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("git was killed"));
    warn.mockClear();
    await expect(
      service.startLanguageServer(id, "main", undefined, "typescript", "auto"),
    ).rejects.toMatchObject({ code: CLOSE.notFound, reason: "no_workspace" });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("git was killed"));
  });
});
