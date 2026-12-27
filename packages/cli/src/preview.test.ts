import { mkdtemp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { assetsFromFolder, embeddedAssets, startPreview } from "#src/preview";

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
});

async function extensionFolder() {
  const folder = await mkdtemp(join(tmpdir(), "preview-"));
  await mkdir(join(folder, "screens"));
  await mkdir(join(folder, "locales"));
  await writeFile(
    join(folder, "extension.json"),
    JSON.stringify({ id: "acme/hello", kind: "module" }),
  );
  await writeFile(join(folder, "locales/en.json"), JSON.stringify({ title: "Hello" }));
  await writeFile(
    join(folder, "screens/hi.screen.json"),
    JSON.stringify({ ui: 1, id: "hi", title: { key: "title" }, body: [] }),
  );
  const pages = await mkdtemp(join(tmpdir(), "page-"));
  await writeFile(join(pages, "preview.html"), "<html>page</html>");
  return { folder, pages };
}

function get(url: string, host?: string, method = "GET") {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const target = new URL(url);
    const req = request(
      {
        method,
        host: target.hostname,
        port: target.port,
        path: target.pathname,
        headers: host ? { host } : {},
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("extension preview server", () => {
  it("listens on 127.0.0.1 only, gives the page and the state of the folder", async () => {
    const { folder, pages } = await extensionFolder();
    const preview = await startPreview({ folder, assets: assetsFromFolder(pages), port: 4400 });
    closers.push(preview.close);
    expect(preview.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect((await get(`${preview.url}/`)).body).toBe("<html>page</html>");
    const state = JSON.parse((await get(`${preview.url}/__preview/state`)).body);
    expect(state.key).toBe("acme--hello");
    expect(state.languages).toEqual([{ code: "en", missing: [] }]);
    expect(state.version).toBe(1);
  });

  it("refuses another host name and paths that leave the page folder", async () => {
    const { folder, pages } = await extensionFolder();
    const preview = await startPreview({ folder, assets: assetsFromFolder(pages), port: 4410 });
    closers.push(preview.close);
    expect((await get(`${preview.url}/`, "evil.example")).status).toBe(403);
    expect((await get(`${preview.url}/..%2Fextension.json`)).status).toBe(404);
  });

  it("writes nothing: a request that is not a read is refused and the folder is the same after", async () => {
    const { folder, pages } = await extensionFolder();
    const snapshot = async () =>
      JSON.stringify(
        await Promise.all(
          (await readdir(folder, { recursive: true }))
            .toSorted()
            .map(async (name) => [name, await readFile(join(folder, name)).catch(() => null)]),
        ),
      );
    const before = await snapshot();
    const preview = await startPreview({ folder, assets: assetsFromFolder(pages), port: 4430 });
    closers.push(preview.close);
    for (const method of ["POST", "PUT", "DELETE"]) {
      expect((await get(`${preview.url}/__preview/state`, undefined, method)).status).toBe(403);
    }
    await get(`${preview.url}/__preview/state`);
    expect(await snapshot()).toBe(before);
  });

  it("moves to a free port when the one asked is taken", async () => {
    const { folder, pages } = await extensionFolder();
    const first = await startPreview({ folder, assets: assetsFromFolder(pages), port: 4420 });
    const second = await startPreview({ folder, assets: assetsFromFolder(pages), port: 4420 });
    closers.push(first.close, second.close);
    expect(second.url).not.toBe(first.url);
  });

  it("reads the page it carries, and has none in a source that was not built", async () => {
    const { gzipSync } = await import("node:zlib");
    expect(embeddedAssets({})).toBeUndefined();
    const assets = embeddedAssets({
      "preview.html": gzipSync("<html>carried</html>").toString("base64"),
    });
    expect(Buffer.from((await assets!.read("preview.html"))!).toString()).toBe(
      "<html>carried</html>",
    );
    expect(await assets!.read("assets/none.js")).toBeUndefined();
  });
});
