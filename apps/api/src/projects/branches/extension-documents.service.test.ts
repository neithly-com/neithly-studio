import { describe, expect, it, vi } from "vitest";

import { ExtensionDocumentsService } from "#src/projects/branches/extension-documents.service";
import { ExecutorError } from "#src/projects/repository/executor-client";

const HEAD = "1".repeat(40);
const SHA = "2".repeat(40);
const notFound = () => new ExecutorError(404, "not_found", "none");

function service({
  drawn = ["hello"],
  declared = [],
  draft,
  file,
  broken,
}: {
  drawn?: string[];
  declared?: { id: string; file: string; maxBytes: number; default: unknown }[];
  draft?: { base: string; baseSha: string | null; updatedAt: string };
  file?: { commit: string; sha: string };
  broken?: Error;
} = {}) {
  const save = vi.fn(async (_id: string, body: { path: string }) => ({
    path: body.path,
    updatedAt: "2026-12-24T07:00:00.000Z",
  }));
  const drafts = {
    get: vi.fn(async () => {
      if (draft) return draft;
      throw broken ?? notFound();
    }),
    list: vi.fn(async () => ({ head: HEAD })),
    save,
  };
  const repositories = {
    file: vi.fn(async () => {
      if (file) return file;
      throw notFound();
    }),
  };
  const screens = {
    of: vi.fn(async () => ({
      screens: drawn.map((extension) => ({ extension, screen: {} })),
      documents: [{ extension: "hello", declarations: declared }],
    })),
  };
  const subject = new ExtensionDocumentsService(
    screens as never,
    drafts as never,
    repositories as never,
  );
  return { subject, save };
}

const body = { branch: "dev", extension: "hello", file: "settings.json", value: { strict: true } };

describe("writing a document of an extension", () => {
  it("makes the path itself, from the extension and the file", async () => {
    const { subject, save } = service();
    await subject.write("p", body);
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]?.[1]).toMatchObject({
      path: "packages/hello/data/settings.json",
      base: HEAD,
      baseSha: null,
    });
  });

  it("writes over the draft there, saying which one it read", async () => {
    const { subject, save } = service({
      draft: { base: HEAD, baseSha: SHA, updatedAt: "2026-12-24T06:00:00.000Z" },
    });
    await subject.write("p", body);
    expect(save.mock.calls[0]?.[1]).toMatchObject({
      previous: "2026-12-24T06:00:00.000Z",
      baseSha: SHA,
    });
  });

  it("says the draft the screen read, not the one there now (#1713)", async () => {
    const { subject, save } = service({
      draft: { base: HEAD, baseSha: SHA, updatedAt: "2026-12-24T06:00:00.000Z" },
    });
    await subject.write("p", { ...body, previous: "2026-12-24T05:00:00.000Z" });
    await subject.write("p", { ...body, previous: null });
    expect(
      save.mock.calls.map((call) => (call[1] as { previous?: string | null }).previous),
    ).toEqual(["2026-12-24T05:00:00.000Z", null]);
  });

  it("refuses a write worked out from a draft that is gone since (#1713)", async () => {
    const { subject, save } = service({ file: { commit: HEAD, sha: SHA } });
    await expect(
      subject.write("p", { ...body, previous: "2026-12-24T05:00:00.000Z" }),
    ).rejects.toMatchObject({ problem: "draft_changed" });
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses a write over a file of the branch committed since it was read (#1713)", async () => {
    const { subject, save } = service({ file: { commit: HEAD, sha: SHA } });
    await expect(
      subject.write("p", { ...body, previous: null, baseSha: "3".repeat(40) }),
    ).rejects.toMatchObject({ problem: "draft_changed" });
    expect(save).not.toHaveBeenCalled();
    await subject.write("p", { ...body, previous: null, baseSha: SHA });
    expect(save).toHaveBeenCalledOnce();
  });

  it("starts from the file of the branch when no draft holds it", async () => {
    const { subject, save } = service({ file: { commit: HEAD, sha: SHA } });
    await subject.write("p", body);
    expect(save.mock.calls[0]?.[1]).toMatchObject({ base: HEAD, baseSha: SHA, previous: null });
  });

  it("does not take another failure of the executor for a missing draft", async () => {
    const failed = new ExecutorError(500, "dev_unavailable", "down");
    const { subject, save } = service({ broken: failed });
    await expect(subject.write("p", body)).rejects.toBe(failed);
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses an extension whose screens the tool does not draw, as if it were not there", async () => {
    const { subject, save } = service({ drawn: [] });
    await expect(subject.write("p", body)).rejects.toMatchObject({
      statusCode: 404,
      problem: "not_found",
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses a value that reaches a prototype", async () => {
    const { subject, save } = service();
    const value = JSON.parse('{"a":{"__proto__":{"x":1}}}');
    await expect(subject.write("p", { ...body, value })).rejects.toBeInstanceOf(ExecutorError);
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses a file the extension did not declare once it declares some", async () => {
    const declared = [{ id: "rules", file: "rules.json", maxBytes: 100, default: {} }];
    const { subject, save } = service({ declared });
    await expect(subject.write("p", body)).rejects.toMatchObject({ statusCode: 400 });
    await subject.write("p", { ...body, file: "rules.json", value: { a: 1 } });
    expect(save).toHaveBeenCalledOnce();
  });

  it("holds a document to the size its declaration gives", async () => {
    const declared = [{ id: "rules", file: "rules.json", maxBytes: 20, default: {} }];
    const { subject, save } = service({ declared });
    await expect(
      subject.write("p", { ...body, file: "rules.json", value: { text: "x".repeat(50) } }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(save).not.toHaveBeenCalled();
  });
});
