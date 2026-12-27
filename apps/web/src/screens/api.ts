import { readFile } from "@repo/element-index";
import { HttpResponse, http } from "msw";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { files } from "#src/screens/sources";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};

const notFound = () =>
  HttpResponse.json({ statusCode: 404, problem: "not_found", message: "No file" }, { status: 404 });

/** The folders of the tree: each one lists the files and the folders directly under it. */
function listing(folder: string) {
  const names = new Set<string>();
  const entries: unknown[] = [];
  for (const [path, source] of Object.entries(files)) {
    if (folder !== "" && !path.startsWith(`${folder}/`)) continue;
    const rest = folder === "" ? path : path.slice(folder.length + 1);
    const [head = "", ...more] = rest.split("/");
    if (more.length === 0) {
      entries.push({ name: head, path, type: "file", size: source.length });
    } else if (!names.has(head)) {
      names.add(head);
      entries.push({
        name: head,
        path: folder === "" ? head : `${folder}/${head}`,
        type: "folder",
        size: null,
      });
    }
  }
  return entries;
}

/** The API of the editor over `files`, as the real one answers; the same for every screen. */
export const mockScreensApi = () =>
  mockApi(
    getListProjectsMockHandler({ projects: [project] }),
    http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
    http.get("*/projects/:projectId/repository/drafts", () =>
      HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
    ),
    http.get("*/projects/:projectId/extension-screens", () =>
      HttpResponse.json({
        branch: "main",
        screens: [],
        hidden: [],
        problems: [],
        locales: [],
        documents: [],
        stale: false,
      }),
    ),
    http.get("*/projects/:projectId/repository/files", () =>
      HttpResponse.json({ branch: "main", paths: Object.keys(files).toSorted(), truncated: false }),
    ),
    http.get("*/projects/:projectId/repository/index", () =>
      HttpResponse.json({
        branch: "main",
        head: HEAD,
        truncated: false,
        problems: [],
        elements: Object.entries(files).flatMap(
          ([path, source]) => readFile(path, source).elements,
        ),
      }),
    ),
    http.get("*/projects/:projectId/repository/tree", ({ request }) => {
      const path = new URL(request.url).searchParams.get("path") ?? "";
      return HttpResponse.json({ branch: "main", path, entries: listing(path) });
    }),
    http.get("*/projects/:projectId/repository/file", ({ request }) => {
      const path = new URL(request.url).searchParams.get("path") ?? "";
      const content = files[path];
      return content === undefined
        ? notFound()
        : HttpResponse.json({
            branch: "main",
            path,
            sha: "a".repeat(40),
            commit: HEAD,
            size: content.length,
            encoding: "utf-8",
            content,
          });
    }),
  );
