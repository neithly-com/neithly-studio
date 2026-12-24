import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { Api } from "#src/api";
import { respond } from "#src/respond";

const projectId = z.uuid().describe("The id of the project, from list_projects");
const branch = z.string().min(1).max(200).describe("The name of a branch, from list_branches");
const name = z
  .string()
  .min(1)
  .max(214)
  .describe("The name of an npm package: necord, @nestjs/common");
const target = z
  .string()
  .min(1)
  .max(200)
  .describe("Where it goes: apps/<name>, packages/<name>, or . for the root of the project");

/** How much of a readme a tool gives back: the rest costs the reader more than it tells. */
const README_LIMIT = 4000;

/**
 * The tools that search and change the npm packages of a project (ADR 0089), with the checks of
 * the console: only packages of the registry of the installation, install scripts blocked,
 * written as drafts and committed by the caller. Nothing here can allow an install script: that is an admin's choice, made in the console.
 */
export function registerPackageTools(server: McpServer, api: Api, { writes }: { writes: boolean }) {
  server.registerTool(
    "search_packages",
    {
      description:
        'Searches the npm registry of the installation for packages. Example: {projectId, text: "discord"}.',
      inputSchema: { projectId, text: z.string().trim().min(1).max(100) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ projectId: project, text }) =>
      respond(() => api.get(`/projects/${project}/packages/search`, { text })),
  );

  server.registerTool(
    "get_package",
    {
      description:
        'Reads the page of a package: its version, licence, install scripts, types, known vulnerabilities (advisories, null when the registry could not say), flags (copyleft licence, deprecated, published this week, few downloads, name close to a popular package) and the start of its readme. Read it before adding a package. Example: {projectId, name: "necord"}.',
      inputSchema: { projectId, name, version: z.string().max(64).optional() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ projectId: project, name: wanted, version }) =>
      respond(async () => {
        const details = (await api.get(`/projects/${project}/packages/details`, {
          name: wanted,
          ...(version === undefined ? {} : { version }),
        })) as { readme?: string | null; versions?: unknown[] };
        return {
          ...details,
          readme: details.readme?.slice(0, README_LIMIT) ?? null,
          versions: details.versions?.slice(0, 10),
        };
      }),
  );

  if (!writes) return;
  const annotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  const change = (action: "add" | "update" | "remove", description: string) =>
    server.registerTool(
      `${action}_package`,
      {
        description: `${description} It writes the change as drafts of the branch (package.json, pnpm-lock.yaml, and pnpm-workspace.yaml for the scripts) and commits nothing: call commit_changes with all of these paths together when you choose, or give the drafts up to cancel. Install scripts of the package and of its dependencies stay blocked, and only an admin can allow one in the console. A protected branch is refused. Needs the role Developer or Admin.`,
        inputSchema: {
          projectId,
          branch,
          name,
          ...(action === "remove"
            ? {}
            : { version: z.string().max(64).optional().describe("An exact version, or latest") }),
          target,
          ...(action === "remove"
            ? {}
            : { dev: z.boolean().optional().describe("A development tool, not used at run time") }),
        },
        annotations,
      },
      ({ projectId: project, ...body }) =>
        respond(() => api.send("POST", `/projects/${project}/packages`, { action, ...body })),
    );
  change(
    "add",
    'Adds an npm package to an application, a shared package or the root. Example: {projectId, branch: "mcp/bot", name: "necord", target: "apps/bot"}.',
  );
  change(
    "update",
    'Moves a package to another version. Example: {projectId, branch, name, version: "7.1.2", target: "apps/bot"}.',
  );
  change(
    "remove",
    'Removes an npm package. Example: {projectId, branch, name, target: "apps/bot"}.',
  );
}
