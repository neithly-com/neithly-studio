import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { ApiError, type Api } from "#src/api";
import {
  CHECK_WAIT_MS,
  checkDrafts,
  type DraftRead,
  type FileRead,
  hiddenEffectsOf,
  orMissing,
  problemsOf,
  repository,
} from "#src/files";
import { unloadedModules } from "#src/modules";
import { respond } from "#src/respond";

const projectId = z.uuid().describe("The id of the project, from list_projects");
const branch = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._/-]+$/)
  .describe("The name of a branch, from list_branches");
// A path of the repository: relative, with no `..`, as the API checks it again.
const path = z
  .string()
  .min(1)
  .max(1024)
  .refine((value) => !value.startsWith("/") && !value.split("/").includes(".."), {
    message: "A path of the repository is relative and has no `..`",
  })
  .describe(
    "A path from the root of the repository, e.g. apps/api/src/orders/ship-order.workflow.ts",
  );
const text = z.string().max(2_000_000);

/**
 * The tools that read and write the code of a project (ADR 0050), as the explorer and the editor
 * do: a write is a draft of a branch, formatted by the project's formatter and read again by the
 * parser of the editor, whose problems come back with it; a commit takes the drafts to the branch.
 * A protected branch refuses them (409 `branch_protected`), as in the editor.
 */
export function registerCodeTools(server: McpServer, api: Api, { writes }: { writes: boolean }) {
  function read(
    name: string,
    description: string,
    shape: z.ZodRawShape,
    run: (input: never) => Promise<unknown>,
  ) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: shape,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) => respond(() => run(input as never)),
    );
  }
  function write(
    name: string,
    description: string,
    shape: z.ZodRawShape,
    run: (input: never) => Promise<unknown>,
  ) {
    if (!writes) return;
    server.registerTool(
      name,
      {
        description: `${description} Changes the code of the project: needs the role Developer or Admin.`,
        inputSchema: shape,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      (input) => respond(() => run(input as never)),
    );
  }

  read(
    "list_branches",
    "Lists the branches of the repository of a project, each with the commit it is at, and its default branch. Example: {projectId}.",
    { projectId },
    async ({ projectId: project }: { projectId: string }) => {
      const repo = (await api.get(repository(project))) as {
        workspace: { defaultBranch: string; branches: unknown[] } | null;
      };
      return (
        repo.workspace ?? {
          problem: "The project has no repository yet, or the executor does not answer",
        }
      );
    },
  );
  read(
    "list_files",
    'Lists the path of every file of a branch (never node_modules), as committed. Example: {projectId, branch: "main"}.',
    { projectId, branch },
    ({ projectId: project, branch: name }: { projectId: string; branch: string }) =>
      api.get(`${repository(project)}/files`, { branch: name }),
  );
  read(
    "list_directory",
    'Lists the folders and files directly under a path of a branch; the root when `path` is left out. Example: {projectId, branch: "main", path: "apps/api/src"}.',
    { projectId, branch, path: path.optional() },
    ({
      projectId: project,
      branch: name,
      path: at,
    }: {
      projectId: string;
      branch: string;
      path?: string;
    }) => api.get(`${repository(project)}/tree`, { branch: name, path: at }),
  );
  read(
    "read_file",
    'Reads a file of a branch as the editor shows it: the draft if one was saved and not committed yet, else the committed text. Example: {projectId, branch: "main", path: "apps/api/src/orders/orders.table.ts"}.',
    { projectId, branch, path },
    async ({
      projectId: project,
      branch: name,
      path: at,
    }: {
      projectId: string;
      branch: string;
      path: string;
    }) => {
      const draft = await orMissing<DraftRead>(
        api.get(`${repository(project)}/drafts/file`, { branch: name, path: at }),
      );
      if (draft && draft.content !== null) {
        return { path: at, from: "draft", encoding: draft.encoding, content: draft.content };
      }
      if (draft) return { path: at, from: "draft", deleted: true };
      const file = (await api.get(`${repository(project)}/file`, {
        branch: name,
        path: at,
      })) as FileRead;
      return {
        path: at,
        from: "commit",
        commit: file.commit,
        encoding: file.encoding,
        content: file.content,
      };
    },
  );
  read(
    "list_drafts",
    "Lists the files changed on a branch and not committed yet (added, modified, deleted), and whether each is behind its branch or holds conflicts. Example: {projectId, branch}.",
    { projectId, branch },
    ({ projectId: project, branch: name }: { projectId: string; branch: string }) =>
      api.get(`${repository(project)}/drafts`, { branch: name }),
  );
  read(
    "read_index",
    "Reads what the code of a branch holds as the editor understands it: its workflows (with their steps), functions, events and tables, its routes, and the problems found in the code (each with the file, the place and the sentence the editor shows), and the modules no other module imports. Use it after a commit to check the project. Example: {projectId, branch}.",
    { projectId, branch },
    async ({ projectId: project, branch: name }: { projectId: string; branch: string }) => {
      const index = (await api.get(`${repository(project)}/index`, { branch: name })) as {
        problems?: unknown[];
      };
      const unloaded = await unloadedModules(api, project, name);
      return { ...index, problems: [...(index.problems ?? []), ...unloaded] };
    },
  );
  read(
    "compare_branches",
    'Compares two branches before a merge: the commits and files `source` has that `target` lacks, the files that would conflict, and whether it is a fast-forward. Example: {projectId, source: "feature/x", target: "main"}.',
    { projectId, source: branch, target: branch },
    ({
      projectId: project,
      source,
      target,
    }: {
      projectId: string;
      source: string;
      target: string;
    }) => api.get(`/projects/${project}/branch-merges/comparison`, { source, target }),
  );

  write(
    "write_file",
    'Writes a file on a branch, as a draft (create it, or replace its whole text). TypeScript is formatted by the project\'s formatter first; a file the formatter cannot parse is refused with the formatter\'s exact message and nothing is saved. The editor\'s own checks then read it: the answer lists their problems (errors and warnings, with the place), which you must fix by writing the file again. `problems` does not include type errors nor unresolved imports: pass `check: true` (on the last file of a change) to run the checks of the branch with its drafts and get their output, which takes up to 45 s. Nothing is committed: call commit_changes. Example: {projectId, branch: "feature/x", path: "apps/api/src/orders/orders.table.ts", content: "…"}.',
    {
      projectId,
      branch,
      path,
      content: text,
      check: z.boolean().optional().describe("Also run the types, lint and tests, with the drafts"),
    },
    async ({
      projectId: project,
      branch: name,
      path: at,
      content,
      check = false,
    }: {
      projectId: string;
      branch: string;
      path: string;
      content: string;
      check?: boolean;
    }) => {
      // Taken now: what the save itself takes counts in the time a client waits.
      const deadline = Date.now() + CHECK_WAIT_MS;
      let body = content;
      if (at.endsWith(".ts")) {
        body = (
          (await api.send("POST", `${repository(project)}/format`, {
            branch: name,
            path: at,
            content,
          })) as { content: string }
        ).content;
      }
      const repo = (await api.get(repository(project))) as {
        workspace: { branches: { name: string; head: string }[] } | null;
      };
      const head = repo.workspace?.branches.find((item) => item.name === name)?.head;
      if (!head)
        throw new ApiError(`The branch ${name} does not exist: create it with create_branch`);
      const committed = await orMissing<FileRead>(
        api.get(`${repository(project)}/file`, { branch: name, path: at }),
      );
      const draft = await orMissing<DraftRead>(
        api.get(`${repository(project)}/drafts/file`, { branch: name, path: at }),
      );
      await api.send("PUT", `${repository(project)}/drafts`, {
        branch: name,
        path: at,
        content: body,
        encoding: "utf-8",
        base: head,
        baseSha: committed?.sha ?? null,
        ...(draft ? { previous: draft.updatedAt } : {}),
      });
      // The draft is saved by now: a check that cannot run is said beside it, never instead.
      const unchecked = (error: unknown) => {
        if (!(error instanceof ApiError)) throw error;
        return { error: error.message };
      };
      const hidden = await hiddenEffectsOf(api, project, name, at, body).catch(unchecked);
      return {
        saved: true,
        branch: name,
        path: at,
        formatted: body !== content,
        problems: [...problemsOf(at, body), ...(Array.isArray(hidden) ? hidden : [])],
        ...(Array.isArray(hidden) ? {} : { importsNotChecked: hidden.error }),
        ...(check
          ? { checks: await checkDrafts(api, project, name, { deadline }).catch(unchecked) }
          : { typesChecked: false }),
      };
    },
  );
  write(
    "move_file",
    "Moves or renames a file of a branch, as drafts. It does not rewrite the imports of the other files: read_index and write_file them. Example: {projectId, branch, from, to}.",
    { projectId, branch, from: path, to: path },
    ({
      projectId: project,
      branch: name,
      from,
      to,
    }: {
      projectId: string;
      branch: string;
      from: string;
      to: string;
    }) => api.send("POST", `${repository(project)}/drafts/move`, { branch: name, from, to }),
  );
  write(
    "delete_file",
    "Deletes a file of a branch, as a draft; deleting a file only added by a draft gives the draft up. Example: {projectId, branch, path}.",
    { projectId, branch, path },
    ({
      projectId: project,
      branch: name,
      path: at,
    }: {
      projectId: string;
      branch: string;
      path: string;
    }) => api.send("POST", `${repository(project)}/drafts/delete`, { branch: name, path: at }),
  );
  write(
    "commit_changes",
    'Commits drafts of a branch (all of them, or the `paths` given), with the account as the author, and pushes the branch when the project has a remote. Refused if a draft is behind its branch or holds conflicts. Example: {projectId, branch, message: "feat: add the orders table"}.',
    {
      projectId,
      branch,
      message: z.string().trim().min(1).max(10_000),
      paths: z.array(path).min(1).max(1000).optional(),
    },
    async ({
      projectId: project,
      branch: name,
      message,
      paths,
    }: {
      projectId: string;
      branch: string;
      message: string;
      paths?: string[];
    }) => {
      const author = await authorOf(api);
      const files =
        paths ??
        (
          (await api.get(`${repository(project)}/drafts`, { branch: name })) as {
            drafts: { path: string }[];
          }
        ).drafts.map((draft) => draft.path);
      if (files.length === 0) throw new ApiError(`The branch ${name} has no draft to commit`);
      return api.send("POST", `${repository(project)}/commits`, {
        branch: name,
        message,
        author,
        paths: files,
      });
    },
  );
  write(
    "create_branch",
    'Creates a branch from another one, pushed when the project has a remote. Example: {projectId, name: "mcp/orders", from: "main"}.',
    { projectId, name: branch, from: branch },
    ({ projectId: project, name, from }: { projectId: string; name: string; from: string }) =>
      api.send("POST", `${repository(project)}/branches`, { name, from }),
  );
  write(
    "merge_branches",
    'Merges `source` into `target` through git. Refused when the two conflict (see compare_branches) or when `target` is the branch of a protected environment. Example: {projectId, source: "mcp/orders", target: "main", message}.',
    { projectId, source: branch, target: branch },
    async ({
      projectId: project,
      source,
      target,
    }: {
      projectId: string;
      source: string;
      target: string;
    }) => {
      const comparison = (await api.get(`/projects/${project}/branch-merges/comparison`, {
        source,
        target,
      })) as {
        source: { head: string };
        target: { head: string | null };
      };
      const author = await authorOf(api);
      return api.send(
        "POST",
        `/projects/${project}/branch-merges?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`,
        {
          expected: { source: comparison.source.head, target: comparison.target.head },
          author,
        },
      );
    },
  );
}

/** The author of a commit: the account the server is signed in as. */
async function authorOf(api: Api) {
  const session = (await api.get("/session")) as {
    account: { name: string; email: string } | null;
  };
  if (!session.account) {
    throw new ApiError("A commit needs an account to be its author: set NEITHLY_STUDIO_API_KEY");
  }
  return { name: session.account.name, email: session.account.email };
}
