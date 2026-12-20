import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { ApiError, type Api, type Query } from "#src/api";

const id = z.uuid();
const projectId = id.describe("The id of the project, from list_projects");
const environmentId = id.describe("The id of an environment of the project, from list_projects");
const applicationId = id.describe(
  "The id of an application of the project, from list_applications",
);

/** What a tool is called with, once the client's arguments passed the schema of the tool. */
type Input = Record<string, string | number | undefined>;

/** A required argument: the schema of the tool already made sure it is there. */
const at = (input: Input, key: string) => String(input[key]);

const projectPath = (project: string) => `/projects/${project}`;
const environmentPath = (project: string, environment: string) =>
  `${projectPath(project)}/environments/${environment}`;

/**
 * The tools of the server (ADR 0050): each one reads one route of the API and gives its answer
 * as JSON. They only read, which they say to the client (`readOnlyHint`); the account the server
 * signs in as sets what they may read.
 */
export function createServer(api: Api) {
  const server = new McpServer({ name: "nocode", version: "0.1.0" });

  function read(
    name: string,
    description: string,
    shape: z.ZodRawShape,
    route: (input: Input) => [string, Query?],
  ) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: shape,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async (input) => {
        try {
          const [path, query] = route(input as Input);
          const body = await api.get(path, query);
          return { content: [{ type: "text" as const, text: JSON.stringify(body, null, 2) }] };
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          return { isError: true, content: [{ type: "text" as const, text: error.message }] };
        }
      },
    );
  }

  read(
    "list_projects",
    "Lists the projects of the tool, each with its applications and its environments (Local, Dev, Staging, Production) and their ids.",
    {},
    () => ["/projects"],
  );
  read(
    "list_applications",
    "Lists the applications of a project: their name, kind and folder, and whether the repository has them yet.",
    { projectId },
    (input) => [`${projectPath(at(input, "projectId"))}/applications`],
  );
  read(
    "list_workflows",
    "Lists the workflows an environment runs, with their versions and how many runs are active.",
    { projectId, environmentId },
    (input) => [`${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/workflows`],
  );
  read(
    "list_routes",
    "Lists the routes an API of an environment serves: what each takes, gives and is for.",
    { projectId, environmentId, applicationId },
    (input) => [
      `${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/applications/${at(input, "applicationId")}/routes`,
    ],
  );
  read(
    "list_runs",
    "Lists the runs of an environment, the latest first, with their workflow, status and duration. Pass `after` (the id of the last run read) for the next page.",
    {
      projectId,
      environmentId,
      workflow: z
        .string()
        .max(200)
        .optional()
        .describe("One workflow slug, or several with commas"),
      status: z.string().max(200).optional().describe("One status, or several with commas"),
      after: id.optional().describe("The id of the last run of the page before"),
      limit: z.number().int().min(1).max(100).optional(),
    },
    (input) => {
      const { projectId, environmentId, ...query } = input;
      return [`${environmentPath(String(projectId), String(environmentId))}/runs`, query];
    },
  );
  read(
    "get_run",
    "Reads one run: its workflow, its status, and its steps with their results or their error.",
    { projectId, environmentId, runId: id.describe("The id of the run, from list_runs") },
    (input) => [
      `${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/runs/${at(input, "runId")}`,
    ],
  );
  read(
    "read_logs",
    "Reads the last lines an API of an environment wrote, oldest first. Narrow them by level, words, or the run that wrote them.",
    {
      projectId,
      environmentId,
      applicationId,
      level: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
      q: z.string().max(200).optional().describe("Words to find in the lines"),
      runId: id.optional().describe("Only the lines written in this run"),
      limit: z.number().int().min(1).max(500).optional(),
    },
    (input) => {
      const { projectId, environmentId, applicationId, ...query } = input;
      return [
        `${environmentPath(String(projectId), String(environmentId))}/applications/${applicationId}/logs`,
        query,
      ];
    },
  );

  return server;
}
