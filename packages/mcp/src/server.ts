import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { Api, Query } from "#src/api";
import { registerCodeTools } from "#src/code-tools";
import { registerElementTools } from "#src/element-tools";
import { buildGuide } from "#src/guide";
import { respond } from "#src/respond";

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
 * as JSON. The read tools say so to the client (`readOnlyHint`); the account the server signs in
 * as sets what they may read. The write tools exist only with `writes` (NOCODE_ALLOW_WRITES), and
 * the API still refuses them to a reader.
 */
export function createServer(api: Api, { writes = false }: { writes?: boolean } = {}) {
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
      (input) =>
        respond(() => {
          const [path, query] = route(input as Input);
          return api.get(path, query);
        }),
    );
  }

  function act(
    name: string,
    description: string,
    shape: z.ZodRawShape,
    route: (input: Input) => [string, ("POST" | "PUT")?, unknown?],
  ) {
    if (!writes) return;
    server.registerTool(
      name,
      {
        description: `${description} Changes the environment: needs the role Developer or Admin.`,
        inputSchema: shape,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      (input) =>
        respond(() => {
          const [path, method = "POST", body] = route(input as Input);
          return api.send(method, path, body);
        }),
    );
  }

  read(
    "list_projects",
    "Lists the projects of the tool, each with its applications and its environments (Local, Dev, Staging, Production) and their ids; start here, every other tool takes these ids. No argument.",
    {},
    () => ["/projects"],
  );
  read(
    "list_applications",
    "Lists the applications of a project: their name, kind and folder, and whether the repository has them yet. Example: {projectId}.",
    { projectId },
    (input) => [`${projectPath(at(input, "projectId"))}/applications`],
  );
  read(
    "list_workflows",
    "Lists the workflows an environment runs, with their versions and how many runs are active. Example: {projectId, environmentId}.",
    { projectId, environmentId },
    (input) => [`${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/workflows`],
  );
  read(
    "list_routes",
    "Lists the routes an API of an environment serves: what each takes, gives and is for. Example: {projectId, environmentId, applicationId}.",
    { projectId, environmentId, applicationId },
    (input) => [
      `${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/applications/${at(input, "applicationId")}/routes`,
    ],
  );
  read(
    "list_runs",
    'Lists the runs of an environment, the latest first, with their workflow, status and duration. Pass `after` (the id of the last run read) for the next page. Example: {projectId, environmentId, status: "failed", workflow: "ship-order", limit: 20}.',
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
    "Reads one run: its workflow, its status, and its steps with their results or their error. Example: {projectId, environmentId, runId}.",
    { projectId, environmentId, runId: id.describe("The id of the run, from list_runs") },
    (input) => [
      `${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/runs/${at(input, "runId")}`,
    ],
  );
  read(
    "read_logs",
    'Reads the last lines an API of an environment wrote, oldest first. Narrow them by level, words, or the run that wrote them. Example: {projectId, environmentId, applicationId, level: "error", runId}.',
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

  const run = (input: Input, action: string) =>
    `${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/applications/${at(input, "applicationId")}/runs/${at(input, "runId")}/${action}`;
  const runShape = {
    projectId,
    environmentId,
    applicationId,
    runId: id.describe("The id of the run, from list_runs"),
  };
  act(
    "cancel_run",
    "Cancels a run: nothing is undone, a run in flight finishes its step first. Example: {projectId, environmentId, applicationId, runId}.",
    runShape,
    (input) => [run(input, "cancel")],
  );
  act(
    "pause_run",
    "Pauses a run: a run in flight finishes its step first. Example: {projectId, environmentId, applicationId, runId}.",
    runShape,
    (input) => [run(input, "pause")],
  );
  act(
    "resume_run",
    "Resumes a paused run. Example: {projectId, environmentId, applicationId, runId}.",
    runShape,
    (input) => [run(input, "resume")],
  );
  act(
    "retry_run",
    "Retries a failed run from the step that failed. Example: {projectId, environmentId, applicationId, runId}.",
    runShape,
    (input) => [run(input, "retry")],
  );
  act(
    "relaunch_run",
    "Starts a new run with the same input as this one, and gives its id. Example: {projectId, environmentId, applicationId, runId}.",
    runShape,
    (input) => [run(input, "relaunch")],
  );
  act(
    "set_workflow_enabled",
    'Cuts a workflow (it takes no new run) or lets it go on again. Example: {projectId, environmentId, applicationId, workflow: "ship-order", enabled: false}.',
    {
      projectId,
      environmentId,
      applicationId,
      workflow: z
        .string()
        .min(1)
        .max(200)
        .describe("The slug of the workflow, from list_workflows"),
      enabled: z.boolean(),
    },
    (input) => [
      `${environmentPath(at(input, "projectId"), at(input, "environmentId"))}/applications/${at(input, "applicationId")}/workflows/${encodeURIComponent(at(input, "workflow"))}/enabled`,
      "PUT",
      { enabled: input.enabled },
    ],
  );

  const guide = buildGuide();
  server.registerResource(
    "build-an-app-guide",
    "nocode://guide/build-an-app",
    {
      title: "Building an app with nocode",
      description:
        "How a project is laid out, the loop to follow, the conventions of workflows and tables, and what the editor's checks reject. Read it before writing code.",
      mimeType: "text/markdown",
    },
    (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: guide }] }),
  );
  // Many clients show tools and not resources: the same text, as a tool.
  server.registerTool(
    "get_guide",
    {
      description:
        "Returns the guide to build an app with this tool (also the resource nocode://guide/build-an-app): the project layout, the loop to follow, the conventions of workflows and tables with examples, and what the editor's checks reject. Read it first, before writing any code.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => ({ content: [{ type: "text" as const, text: guide }] }),
  );

  registerCodeTools(server, api, { writes });
  registerElementTools(server, api, { writes });

  return server;
}
