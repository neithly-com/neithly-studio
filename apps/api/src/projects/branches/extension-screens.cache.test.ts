import { describe, expect, it, vi } from "vitest";

import type { ApiEnv } from "#src/env";
import { ExtensionScreensService } from "#src/projects/branches/extension-screens.service";

/** A service over a fake repository and fake drafts: what `of` asks of them is what is counted. */
function held(state: { head: string; drafts: { path: string; updatedAt: string }[] }) {
  const fileList = vi.fn(async () => ({ paths: [] as string[] }));
  const file = vi.fn(async (..._args: unknown[]) => ({ content: "" }));
  const list = vi.fn(async () => ({
    branch: "dev",
    head: state.head,
    drafts: state.drafts.map((draft) => ({
      ...draft,
      kind: "added" as const,
      encoding: "utf-8" as const,
      baseSha: null,
    })),
  }));
  const service = new ExtensionScreensService(
    {
      EXTENSION_REGISTRY_FILE: "/nowhere/registry.json",
      EXTENSION_REGISTRY_KEY: "",
      EXTENSIONS_DIR: "/nowhere/extensions",
      EXTENSION_SCREENS: "all",
    } as unknown as ApiEnv,
    { fileList, file } as never,
    { list, get: vi.fn(async () => ({ encoding: "utf-8", content: "" })) } as never,
  );
  return { service, fileList, file };
}

describe("the screens of a branch, kept by what they were read from (#2073)", () => {
  it("reads the files once for the same head and drafts, and again when a commit or a draft changes", async () => {
    const state = { head: "a", drafts: [{ path: "x.json", updatedAt: "t1" }] };
    const { service, fileList } = held(state);
    await service.of("p", "dev");
    await service.of("p", "dev");
    expect(fileList).toHaveBeenCalledTimes(1);
    // A draft saved again: not the same state.
    state.drafts = [{ path: "x.json", updatedAt: "t2" }];
    await service.of("p", "dev");
    expect(fileList).toHaveBeenCalledTimes(2);
    // A commit moves the head.
    state.head = "b";
    await service.of("p", "dev");
    expect(fileList).toHaveBeenCalledTimes(3);
    // Another branch or project is its own entry.
    await service.of("p", "other");
    await service.of("q", "dev");
    expect(fileList).toHaveBeenCalledTimes(5);
  });

  it("keeps no entry for a read that failed", async () => {
    const state = { head: "a", drafts: [] };
    const { service, fileList } = held(state);
    fileList.mockRejectedValueOnce(new Error("executor down"));
    await expect(service.of("p", "dev")).rejects.toThrow("executor down");
    await service.of("p", "dev");
    expect(fileList).toHaveBeenCalledTimes(2);
  });

  it("keeps no entry for a read that left a file out, so the next call reads it again", async () => {
    const state = { head: "a", drafts: [] };
    const { service, fileList, file } = held(state);
    fileList.mockResolvedValue({ paths: ["modules/x/a.screen.json"] });
    file.mockRejectedValueOnce(new Error("executor down"));
    await service.of("p", "dev");
    await service.of("p", "dev");
    expect(file).toHaveBeenCalledTimes(2);
    // Once every file is read, the answer is kept.
    await service.of("p", "dev");
    expect(file).toHaveBeenCalledTimes(2);
  });
});
