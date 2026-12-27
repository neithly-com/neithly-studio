import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { Api, Query } from "#src/api";
import { registerCodeTools } from "#src/code-tools";
import { registerElementTools } from "#src/element-tools";
import { registerExtensionTools } from "#src/extension-tools";
import { buildGuide } from "#src/guide";
import { registerOperateTools } from "#src/operate-tools";
import { fromTheProject, READ_AS_DATA } from "#src/origin";
import { registerPackageTools } from "#src/package-tools";
import { registerProjectTools } from "#src/project-tools";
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

/** The steps of a run `get_run` reads in full: a loop can make thousands. */
const STEPS_READ = 50;

const projectPath = (project: string) => `/projects/${project}`;
const environmentPath = (project: string, environment: string) =>
  `${projectPath(project)}/environments/${environment}`;

/**
 * The tools of the server (ADR 0050): each one reads one route of the API and gives its answer
 * as JSON. The read tools say so to the client (`readOnlyHint`); the account of its API key
 * sets what they may read. The write tools exist only with `writes` (NEITHLY_STUDIO_ALLOW_WRITES), and
 * the API still refuses them to a reader.
 */
export function createServer(api: Api, { writes = false }: { writes?: boolean } = {}) {
  const server = new McpServer({ name: "neithly-studio", version: "0.1.0" });

  function read(
    name: string,
    description: string,
    shape: z.ZodRawShape,
    route: (input: Input) => [string, Query?],
    { texts = false } = {},
  ) {
    server.registerTool(
      name,
      {
        description: texts ? `${description} ${READ_AS_DATA}` : description,
        inputSchema: shape,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) =>
        respond(async () => {
          const answer = await api.get(...route(input as Input));
          return texts ? fromTheProject(answer) : answer;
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
  server.registerTool(
    "list_routes",
    {
      description:
        "Lists the routes an API of an environment serves: what each takes, gives and is for. Those of the application only, unless `system` is true (the admin and health routes every API has). Example: {projectId, environmentId, applicationId}.",
      inputSchema: {
        projectId,
        environmentId,
        applicationId,
        system: z.boolean().optional().describe("Also the routes every API of the tool has"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      respond(async () => {
        const answer = (await api.get(
          `${environmentPath(input.projectId, input.environmentId)}/applications/${input.applicationId}/routes`,
        )) as { routes?: { system?: boolean }[] };
        if (input.system === true || !answer.routes) return answer;
        return { ...answer, routes: answer.routes.filter((route) => route.system !== true) };
      }),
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
      status: z
        .string()
        .max(200)
        .optional()
        .describe(
          "One status, or several with commas: pending, running, sleeping, waiting, paused, blocked, completed, failed or cancelled",
        ),
      after: id.optional().describe("The id of the last run of the page before"),
      limit: z.number().int().min(1).max(100).optional(),
    },
    (input) => {
      const { projectId, environmentId, ...query } = input;
      return [`${environmentPath(String(projectId), String(environmentId))}/runs`, query];
    },
    { texts: true },
  );
  server.registerTool(
    "get_run",
    {
      description: `Reads one run: its workflow, its status, and its steps, each with what it was given, what it returned or its error (the first ${STEPS_READ} steps). Example: {projectId, environmentId, runId}. ${READ_AS_DATA}`,
      inputSchema: {
        projectId,
        environmentId,
        runId: id.describe("The id of the run, from list_runs"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      respond(async () => {
        const path = `${environmentPath(input.projectId, input.environmentId)}/runs/${input.runId}`;
        const answer = (await api.get(path)) as { steps?: { key: string }[] };
        if (!answer.steps) return fromTheProject(answer);
        // The run lists its steps without what they hold: each is read by its key.
        const steps = await Promise.all(
          answer.steps.map((step, index) =>
            index < STEPS_READ
              ? // A step that cannot be read stays as the run lists it: the others are still wanted.
                api.get(`${path}/steps/${encodeURIComponent(step.key)}`).catch(() => step)
              : Promise.resolve(step),
          ),
        );
        return fromTheProject({ ...answer, steps });
      }),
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
    { texts: true },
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
    'Cuts a workflow (it takes no new run) or lets it go on again. The input is named `workflow` and holds the slug that list_workflows gives as `slug`. Example: {projectId, environmentId, applicationId, workflow: "ship-order", enabled: false}.',
    {
      projectId,
      environmentId,
      applicationId,
      workflow: z
        .string()
        .min(1)
        .max(200)
        .describe("The slug of the workflow, from list_workflows (its `slug` field)"),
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
    "neithly-studio://guide/build-an-app",
    {
      title: "Building an app with Neithly Studio",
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
        "Returns the guide to build an app with this tool (also the resource neithly-studio://guide/build-an-app): the project layout, the loop to follow, the conventions of workflows and tables with examples, and what the editor's checks reject. Read it first, before writing any code.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => ({ content: [{ type: "text" as const, text: guide }] }),
  );

  registerCodeTools(server, api, { writes });
  registerElementTools(server, api, { writes });
  registerExtensionTools(server, api, { writes });
  registerProjectTools(server, api, { writes });
  registerOperateTools(server, api, { writes });
  registerPackageTools(server, api, { writes });

  return server;
}
