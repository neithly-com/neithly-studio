import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { Api } from "#src/api";
import { respond } from "#src/respond";

const projectId = z.uuid().describe("The id of the project, from list_projects");
const branch = z.string().min(1).max(200).describe("The name of a branch, from list_branches");
const extensionId = z
  .string()
  .min(1)
  .max(40)
  .describe("The id of the extension in this instance: its name, such as basic-auth");

const addShape = {
  projectId,
  extensionId,
  branch,
  apps: z
    .array(z.string())
    .min(1)
    .max(20)
    .describe("The folders in apps/ of the applications it is added to"),
  settings: z
    .record(z.string(), z.union([z.boolean(), z.string()]))
    .optional()
    .describe("The booleans and choices of its settings; a setting left out takes its default"),
  use: z
    .record(z.string(), z.string())
    .optional()
    .describe(
      "The extension chosen for each capability it asks for, by capability, when several give it: {'auth.user@1': 'neithly-com/basic-auth'}. The tool never chooses for you",
    ),
};

/**
 * Adds an extension to a branch (ADR 0091), as the console does, with one difference of rule: it
 * writes the files as drafts of the branch, and never commits (the developer commits what they
 * read), and it never passes `allowDeclared`, so an incompatibility that an extension declares is
 * refused here and left to a person in the console. The same for `openRoutes`: the routes that come
 * closed stay so until a person opens them.
 */
export function registerExtensionTools(
  server: McpServer,
  api: Api,
  { writes }: { writes: boolean },
) {
  const route = (project: string, extension: string, tail = "") =>
    `/projects/${project}/extensions/${extension}${tail}`;
  const body = (input: z.output<z.ZodObject<typeof addShape>>) => {
    const { apps, settings, use } = input;
    return {
      branch: input.branch,
      apps,
      ...(settings ? { settings } : {}),
      ...(use ? { use } : {}),
    };
  };

  server.registerTool(
    "list_extensions",
    {
      description:
        'Lists the extensions added to a branch of a project, with the ones they bring along (reason: chosen or dependency), what they provide and what they require. Example: {projectId, branch: "dev"}.',
      inputSchema: { projectId, branch },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      respond(() => api.get(`/projects/${input.projectId}/extensions`, { branch: input.branch })),
  );
  server.registerTool(
    "preview_extension",
    {
      description:
        'Says what adding an extension would write, before anything is: the extensions brought along or updated with it, the choices left to make (use), the conflicts, what becomes of the access and the rate limit the project set on its routes (routeSettings) and why it would be refused. Nothing is written. Read it, pass the choices in `use`, then call add_extension. Example: {projectId, extensionId: "permissions", branch: "dev", apps: ["api"]}.',
      inputSchema: addShape,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      respond(() =>
        api.send("POST", route(input.projectId, input.extensionId, "/preview"), body(input)),
      ),
  );
  if (!writes) return;
  server.registerTool(
    "add_extension",
    {
      description:
        "Adds an extension and what it needs to applications of a branch, as DRAFTS of that branch: nothing is committed, the developer reads the drafts and commits them. All or nothing: if the plan has a problem, nothing is written. A conflict that an extension declares is refused here and left to a person in the console. A route that may replace one the project had set comes closed (`closed` in routeSettings of the preview): tell the person, who opens it in the console. Call preview_extension first. Needs the role Developer or Admin.",
      inputSchema: addShape,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (input) =>
      respond(() => api.send("POST", route(input.projectId, input.extensionId), body(input))),
  );
}
