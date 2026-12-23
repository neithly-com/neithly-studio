// The code of a guest in Python (ADR 0032): coloured, and read by the language server its kind
// brings (Pyright for FastAPI), in the folder of its application, beside the TypeScript of the
// branch.
import "./styles.css";
import { HttpResponse, http, ws } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { ROOT } from "#src/lib/editor/language-server";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const PATH = "apps/py/src/app/main.py";
const TEXT = 'count: int = "three"\n';

const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};

type Message = { id?: number; method?: string; params?: Record<string, unknown> };

/** Each connection: its address, and what it received. */
const connections: { url: URL; received: Message[] }[] = [];

beforeEach(() => {
  connections.length = 0;
});

/** A language server as Pyright answers: a type error on the first line. */
const lsp = ws.link("ws://*/api/projects/:projectId/repository/lsp");
const server = lsp.addEventListener("connection", ({ client }) => {
  const received: Message[] = [];
  connections.push({ url: new URL(client.url), received });
  client.addEventListener("message", (event) => {
    const message = JSON.parse(typeof event.data === "string" ? event.data : "{}") as Message;
    received.push(message);
    const answer = (result: unknown) =>
      client.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    switch (message.method) {
      case "initialize":
        answer({ capabilities: { hoverProvider: true } });
        break;
      case "textDocument/diagnostic":
        answer({
          kind: "full",
          items: [
            {
              range: { start: { line: 0, character: 13 }, end: { line: 0, character: 20 } },
              severity: 1,
              message: 'Type "Literal[\'three\']" is not assignable to declared type "int"',
            },
          ],
        });
        break;
      default:
        if (message.id !== undefined) answer(null);
    }
  });
});

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  server,
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.get("*/projects/:projectId/repository/jobs", () => HttpResponse.json({ jobs: [] })),
  http.get("*/projects/:projectId/repository/tree", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const entries: Record<string, unknown[]> = {
      "": [{ name: "apps", path: "apps", type: "folder", size: null }],
      apps: [{ name: "py", path: "apps/py", type: "folder", size: null }],
      "apps/py": [{ name: "src", path: "apps/py/src", type: "folder", size: null }],
      "apps/py/src": [{ name: "app", path: "apps/py/src/app", type: "folder", size: null }],
      "apps/py/src/app": [{ name: "main.py", path: PATH, type: "file", size: TEXT.length }],
    };
    return HttpResponse.json({ branch: "main", path, entries: entries[path] ?? [] });
  }),
  http.get("*/projects/:projectId/repository/file", () =>
    HttpResponse.json({
      branch: "main",
      path: PATH,
      sha: "a".repeat(40),
      commit: HEAD,
      size: TEXT.length,
      encoding: "utf-8",
      content: TEXT,
    }),
  ),
);

describe("a Python file in the editor", () => {
  it("is read by the language server of its application, and shows its errors", async () => {
    const screen = await renderApp(`/projects/boutique/editor?path=${encodeURIComponent(PATH)}`);

    await expect.element(screen.getByText("Pyright prêt")).toBeVisible();
    await expect.element(screen.getByText("Python", { exact: true })).toBeVisible();
    // One server, the application's: no TypeScript for a file it does not read.
    expect(connections).toHaveLength(1);
    const { url, received } = connections[0]!;
    expect(url.searchParams.get("branch")).toBe("main");
    expect(url.searchParams.get("app")).toBe("py");
    expect(received[0]?.params).toMatchObject({ rootUri: `${ROOT}apps/py/` });
    await expect
      .poll(() => received.find((message) => message.method === "textDocument/didOpen")?.params)
      .toEqual({
        textDocument: { uri: `${ROOT}${PATH}`, languageId: "python", version: 1, text: TEXT },
      });
    await expect
      .poll(() => document.querySelector(".cm-lintRange-error")?.textContent)
      .toBe('"three"');
    // Coloured as code: the string is a token of its own.
    expect(document.querySelector(".cm-content")?.querySelectorAll("span").length).toBeGreaterThan(
      0,
    );
  });
});
