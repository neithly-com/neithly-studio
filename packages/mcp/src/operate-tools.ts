import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { Api, Query } from "#src/api";
import { askConfirmation, orAsked } from "#src/asking";
import { repository } from "#src/files";
import { fromTheProject, READ_AS_DATA } from "#src/origin";
import { respond } from "#src/respond";

const projectId = z.uuid().describe("The id of the project, from list_projects");
const environmentId = z.uuid().describe("The id of an environment of the project");
const applicationId = z.uuid().describe("The id of an application of the project");
const branch = z.string().min(1).max(200).describe("The name of a branch, from list_branches");

const environment = (input: { projectId: string; environmentId: string }) =>
  `/projects/${input.projectId}/environments/${input.environmentId}`;
const testMode = (input: { projectId: string; environmentId: string; applicationId: string }) =>
  `${environment(input)}/applications/${input.applicationId}/test`;

/**
 * The tools that check a branch, follow and deploy Dev, and try what it runs (ADR 0050): the
 * checks, the Dev view, the test mode and the rows of the console. The API keeps its own rules:
 * the test mode runs on Dev alone, never on Staging, Production or a protected environment.
 */
export function registerOperateTools(server: McpServer, api: Api, { writes }: { writes: boolean }) {
  function read<Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: Shape,
    route: (input: z.output<z.ZodObject<Shape>>) => [string, Query?],
  ) {
    server.registerTool(
      name,
      {
        description: `${description} ${READ_AS_DATA}`,
        inputSchema: shape as z.ZodRawShape,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) =>
        respond(async () => {
          const answer = await api.get(...route(input as z.output<z.ZodObject<Shape>>));
          return fromTheProject(answer);
        }),
    );
  }
  function act<Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: Shape,
    route: (input: z.output<z.ZodObject<Shape>>) => [string, unknown],
    {
      /** It may change or delete data of Dev: a client should ask before it runs. */
      destructive = false,
      /** It answers what the code of the project wrote. */
      texts = false,
    } = {},
  ) {
    if (!writes) return;
    server.registerTool(
      name,
      {
        description: `${description}${texts ? ` ${READ_AS_DATA}` : ""} Needs the role Developer or Admin.`,
        inputSchema: shape as z.ZodRawShape,
        annotations: { readOnlyHint: false, destructiveHint: destructive, openWorldHint: false },
      },
      (input) =>
        respond(async () => {
          const [path, body] = route(input as z.output<z.ZodObject<Shape>>);
          const answer = await orAsked(() => api.send("POST", path, body));
          return texts ? fromTheProject(answer) : answer;
        }),
    );
  }

  read(
    "list_jobs",
    'Lists the latest jobs of a project, the latest first: checks (the default), tests, dev, migrations. Example: {projectId, branch: "main", kind: "checks"}.',
    {
      projectId,
      branch: branch.optional(),
      kind: z.enum(["checks", "tests", "dev", "migrations", "lockfile"]).optional(),
    },
    ({ projectId: project, ...query }) => [`${repository(project)}/jobs`, query],
  );
  read(
    "get_job",
    "Reads one job: its status (queued, running, passed, failed) and its steps with what each wrote. Call it again until it has ended. Example: {projectId, jobId}.",
    { projectId, jobId: z.uuid().describe("The id of the job") },
    (input) => [`${repository(input.projectId)}/jobs/${input.jobId}`],
  );
  read(
    "get_confirmation",
    "Reads what a person answered to a request made with `askConfirmation`: its `state` is waiting, running, done (`result` gives the commit, or the job of the deploy), refused (do not ask again: do otherwise, or talk to the person), expired after 15 minutes, stale (the code changed since: ask again) or failed (`failure` says why). Wait about 30 s between two calls. Example: {projectId, confirmationId}.",
    { projectId, confirmationId: z.uuid().describe("The id given when the person was asked") },
    (input) => [`/projects/${input.projectId}/confirmations/${input.confirmationId}`],
  );
  read(
    "get_dev",
    "Reads the Dev environment: the commit it runs, its latest deploy job, and each application with its status and the end of its output (about 60 lines of its start-up log each: read it when an application stopped). `environmentId` is required: the environment of the project that is Dev, from list_environments. Example: {projectId, environmentId}.",
    { projectId, environmentId },
    (input) => [`${environment(input)}/dev`],
  );
  read(
    "read_rows",
    'Reads rows of a table of an environment. `filter` is a string holding JSON, not a list: a JSON list of conditions, all kept, e.g. \'[{"column":"status","op":"eq","value":"paid"}]\'. Example: {projectId, environmentId, table: "orders", limit: 20}.',
    {
      projectId,
      environmentId,
      table: z
        .string()
        .max(63)
        .regex(/^[A-Za-z0-9_]+$/)
        .describe("The name of the table in the database"),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
      sort: z.string().max(63).optional(),
      order: z.enum(["asc", "desc"]).optional(),
      filter: z.string().max(10_000).optional(),
    },
    ({ projectId: project, environmentId: env, table, ...query }) => [
      `/projects/${project}/environments/${env}/tables/${table}/rows`,
      query,
    ],
  );

  act(
    "run_checks",
    'Starts the checks of a branch (types, lint, tests of the project), as after a commit; `drafts: true` checks the uncommitted files too, or only those of `paths`, as a commit of them would be. Answers the job: follow it with get_job. Example: {projectId, branch: "mcp/orders", drafts: true}.',
    {
      projectId,
      branch,
      drafts: z.boolean().optional(),
      paths: z.array(z.string().max(1024)).min(1).max(1000).optional(),
    },
    ({ projectId: project, ...body }) => [`${repository(project)}/checks`, body],
  );
  act(
    "run_tests",
    "Starts the tests of a branch as committed. Answers the job: follow it with get_job. Example: {projectId, branch}.",
    { projectId, branch },
    ({ projectId: project, ...body }) => [`${repository(project)}/tests`, body],
  );
  act(
    "deploy_dev",
    "Deploys Dev again from the head of its branch. When the migration of that branch could not be written, the deploy is held (`held` in the job): fix the table, or, when you cannot, call again with `askConfirmation: true`: the person of your API key is asked in the console to deploy it all the same (follow it with get_confirmation). Answers the job: follow it with get_job. Example: {projectId, environmentId}.",
    { projectId, environmentId, askConfirmation },
    ({ askConfirmation: asks, ...input }) => [
      `${environment(input)}/dev/deploy`,
      asks ? { anyway: true, askConfirmation: true } : {},
    ],
    // Its migrations run on the data of Dev, and may drop a table.
    { destructive: true },
  );
  const application = { projectId, environmentId, applicationId };
  act(
    "call_route",
    'Calls a route of an API of Dev as a client would, and gives its status, headers and body. The route acts for real on the data of Dev. The call carries the API key of the application itself, so it succeeds on a route protected by the key (`access: "key"`) and on a public one alike: it does not show that a route is open to anyone, read the `access` the route was created with. Example: {projectId, environmentId, applicationId, method: "POST", path: "/orders", body: {total: 12}}.',
    {
      ...application,
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
      path: z.string().min(1).max(2048).describe("From the root of the app, e.g. /orders/1"),
      headers: z.record(z.string(), z.string()).optional(),
      body: z.unknown().optional(),
    },
    ({ projectId: project, environmentId: env, applicationId: app, ...request }) => [
      `${testMode({ projectId: project, environmentId: env, applicationId: app })}/request`,
      request,
    ],
    { destructive: true, texts: true },
  );
  act(
    "send_event",
    'Emits an event of an API of Dev as its code would; the workflows it starts show in list_runs. Example: {projectId, environmentId, applicationId, event: "order.paid", payload: {orderId: "…"}}.',
    { ...application, event: z.string().min(1).max(200), payload: z.unknown().optional() },
    ({ event, payload, ...input }) => [
      `${testMode(input)}/events`,
      { event, payload: payload ?? {} },
    ],
    { destructive: true },
  );
}
