import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { ApiError, type Api } from "#src/api";
import { repository } from "#src/files";
import { respond } from "#src/respond";

const name = z.string().trim().min(1).max(100);
const slug = z.string().min(1).max(63).describe("Lowercase words with dashes: order-desk");

/** The tools that make a project and its applications, as the console does (ADR 0050). */
export function registerProjectTools(server: McpServer, api: Api, { writes }: { writes: boolean }) {
  if (!writes) return;
  const annotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  server.registerTool(
    "create_project",
    {
      description:
        'Creates a project with its applications, its four environments and an empty repository on the branch main. Give every API the project needs now: the database and the workflow engine come with them. Needs the role Developer or Admin. Example: {name: "Order desk", applications: [{slug: "api", name: "API", type: "api"}]}.',
      inputSchema: {
        name,
        slug: slug.optional(),
        applications: z
          .array(z.object({ slug, name, type: z.string().describe("api or web") }))
          .min(1)
          .max(12),
      },
      annotations,
    },
    (input) =>
      respond(async () => {
        const project = (await api.send("POST", "/projects", input)) as { id: string };
        try {
          await api.send("PUT", repository(project.id), { start: "empty" });
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          // The project is made: say so, or it would be made a second time.
          throw new ApiError(
            `The project ${project.id} is created, but not its repository: ${error.message}`,
          );
        }
        return project;
      }),
  );

  server.registerTool(
    "create_application",
    {
      description:
        'Adds an API to a project: the files of apps/<slug> as drafts of the branch (commit them with commit_changes). Needs the role Developer or Admin. Example: {projectId, branch: "mcp/billing", name: "Billing", slug: "billing", port: 3002}.',
      inputSchema: {
        projectId: z.uuid().describe("The id of the project, from list_projects"),
        branch: z.string().min(1).max(200).describe("The name of a branch, from list_branches"),
        name,
        slug,
        port: z.number().int().min(1024).max(65_535).describe("The port it listens on locally"),
        kind: z.string().max(40).optional().describe("nestjs when left out"),
      },
      annotations,
    },
    ({ projectId, ...application }) =>
      respond(() =>
        api.send("POST", `/projects/${projectId}/applications`, { ...application, type: "api" }),
      ),
  );
}
