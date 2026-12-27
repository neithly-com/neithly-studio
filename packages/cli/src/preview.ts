import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { gunzipSync } from "node:zlib";

import { languageStatus, screenProblems, screenWarnings } from "@repo/extensions/screens";
import { screensOfBranch } from "@repo/extensions/screens-of-branch";

import { readExtension } from "#src/extension";
import { EMBEDDED_PAGE } from "#src/preview-assets";

/**
 * `neithly-studio extension preview <folder>` (ADR 0090): the screens of an extension drawn by the
 * console's own components, on the machine of its author. A small server on 127.0.0.1 that gives
 * the page its files and the folder as it is; it writes nothing, anywhere.
 */

/** What the page reads: the folder as the tool would read it from a branch, and what `check` says. */
export async function previewState(folder: string, version: number) {
  const { files } = await readExtension(folder);
  const manifest = JSON.parse(files["extension.json"] ?? "{}") as { id?: unknown };
  const id = typeof manifest.id === "string" ? manifest.id : "preview/extension";
  // The folder of its package in a project: `owner--name`, as the tool names it.
  const key = id.replace("/", "--");
  const found = await screensOfBranch({
    paths: Object.keys(files).map((path) => `packages/${key}/${path}`),
    read: async (path) => files[path.slice(`packages/${key}/`.length)],
    verdict: null,
    mode: "all",
  });
  // A document nobody has written yet shows its example, as the page says.
  const data: Record<string, string> = Object.fromEntries(
    Object.entries(files).filter(([path]) => path.startsWith("data/")),
  );
  for (const { declarations } of found.documents) {
    for (const declaration of declarations) {
      data[`data/${declaration.file}`] ??= JSON.stringify(declaration.default, null, 2);
    }
  }
  return {
    key,
    folder,
    screens: {
      branch: "preview",
      screens: found.screens,
      hidden: found.hidden,
      problems: found.problems,
      locales: found.locales,
      documents: found.documents,
      stale: false,
    },
    files: data,
    problems: screenProblems(files),
    warnings: screenWarnings(files),
    languages: languageStatus(files),
    version,
  };
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

/** Where the built page is: next to the command, or where a developer of the tool points. */
export interface Assets {
  /** The bytes of a file of the page by its path (`assets/x.js`), undefined where there is none. */
  read: (path: string) => Promise<Uint8Array | undefined>;
}

/** The files of a folder, never a path that leaves it. */
export function assetsFromFolder(root: string): Assets {
  return {
    read: async (path) => {
      const clean = normalize(path).replace(/^([/\\])+/, "");
      if (clean.startsWith("..") || clean.includes("\0")) return undefined;
      const file = join(root, clean);
      return (await stat(file).catch(() => undefined))?.isFile() ? readFile(file) : undefined;
    },
  };
}

/** The page carried by the command itself, undefined in a source that was not built. */
export function embeddedAssets(files: Record<string, string> = EMBEDDED_PAGE): Assets | undefined {
  if (files["preview.html"] === undefined) return undefined;
  return {
    read: async (path) => {
      const file = files[path];
      return file === undefined ? undefined : gunzipSync(Buffer.from(file, "base64"));
    },
  };
}

/** The ports the command tries, from this one: the first free is used. */
export const PREVIEW_PORT = 4300;

/**
 * Listens on 127.0.0.1 only, and answers a request only when it is for this address: a page of
 * another site cannot ask for the folder through the name of another host (DNS rebinding). Reads
 * the folder anew when something in it changed; a change is noticed within a second.
 */
export async function startPreview(options: {
  folder: string;
  assets: Assets;
  port?: number;
}): Promise<{ url: string; close: () => Promise<void> }> {
  let version = 1;
  let signature = "";
  let state = await previewState(options.folder, version);

  const refresh = async () => {
    const { files } = await readExtension(options.folder).catch(() => ({ files: {} }));
    const next = JSON.stringify(Object.entries(files).toSorted(([a], [b]) => (a < b ? -1 : 1)));
    if (signature === "") signature = next;
    if (next === signature) return;
    signature = next;
    version += 1;
    state = await previewState(options.folder, version).catch(() => state);
  };

  const server: Server = createServer((request, response) => {
    void answer(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  let listening = options.port ?? PREVIEW_PORT;
  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const host = request.headers.host ?? "";
    const allowed = [`127.0.0.1:${listening}`, `localhost:${listening}`];
    if (!allowed.includes(host) || request.method !== "GET") {
      response.writeHead(403, { "content-type": "text/plain" }).end("Forbidden");
      return;
    }
    const { pathname } = new URL(request.url ?? "/", `http://${host}`);
    if (pathname === "/__preview/state") {
      await refresh();
      response.writeHead(200, { "content-type": TYPES[".json"]!, "cache-control": "no-store" });
      response.end(JSON.stringify(state));
      return;
    }
    const path = pathname === "/" ? "preview.html" : decodeURIComponent(pathname.slice(1));
    const body = await options.assets.read(path);
    if (body === undefined) {
      response
        .writeHead(404, { "content-type": "text/plain" })
        .end(
          path === "preview.html"
            ? "The page of the preview is not built: run `pnpm --filter @repo/web build:preview`."
            : "Not found",
        );
      return;
    }
    response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    response.end(body);
  };

  // The first free port from the one asked: an author with another preview open still starts.
  for (let tries = 0; ; tries += 1) {
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(listening, "127.0.0.1", () => {
          server.off("error", reject);
          resolve();
        });
      });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE" || tries >= 20) throw error;
      listening += 1;
    }
  }
  return {
    url: `http://127.0.0.1:${listening}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
