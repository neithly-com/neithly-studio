import { z } from "zod";

import {
  RUN_SORTS,
  runConditionsSchema,
  tableNameSchema,
  workflowEnabledBodySchema,
} from "./admin";
import {
  connectionTestSchema,
  createApplicationSchema,
  createProjectSchema,
  newSavedViewSchema,
  PROJECT_IMAGE_KINDS,
  projectImageSchema,
  renameApplicationSchema,
  renameProjectSchema,
  saveEnvironmentSchema,
  saveViewSchema,
  workflowSlugSchema,
} from "./projects";

// What a route of the projects reads in its address, its query and its body, by name.

/** The address of a route on one project. */
export const projectParamsSchema = z.object({ projectId: z.uuid() });

export type ProjectParams = z.output<typeof projectParamsSchema>;

/** The address of a route on one environment of a project. */
export const environmentParamsSchema = projectParamsSchema.extend({ environmentId: z.uuid() });

export type EnvironmentParams = z.output<typeof environmentParamsSchema>;

/** The address of a route on one application deployed in an environment. */
export const deploymentParamsSchema = environmentParamsSchema.extend({ applicationId: z.uuid() });
export type DeploymentParams = z.output<typeof deploymentParamsSchema>;

/** The address of a run of one API of an environment. */
export const deploymentRunParamsSchema = deploymentParamsSchema.extend({ runId: z.uuid() });

export type DeploymentRunParams = z.output<typeof deploymentRunParamsSchema>;

/** The address of a workflow of one API of an environment. */
export const deploymentWorkflowParamsSchema = deploymentParamsSchema.extend({
  workflow: z.string().min(1).max(200),
});

export type DeploymentWorkflowParams = z.output<typeof deploymentWorkflowParamsSchema>;

export const tableParamsSchema = environmentParamsSchema.extend({ table: tableNameSchema });

export type TableParams = z.output<typeof tableParamsSchema>;

export const runParamsSchema = environmentParamsSchema.extend({ runId: z.uuid() });

export type RunParams = z.output<typeof runParamsSchema>;

export const stepParamsSchema = runParamsSchema.extend({ key: z.string().min(1) });

export type StepParams = z.output<typeof stepParamsSchema>;

/** The most runs the platform asks for in a page. */
export const MAX_RUNS_PER_PAGE = 100;

export const runsQuerySchema = runConditionsSchema.extend({
  sort: z.enum(RUN_SORTS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  after: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(MAX_RUNS_PER_PAGE).optional(),
});

export type RunsQuery = z.output<typeof runsQuerySchema>;

export const viewParamsSchema = projectParamsSchema.extend({ viewId: z.uuid() });

export type ViewParams = z.output<typeof viewParamsSchema>;

export const hiddenParamsSchema = projectParamsSchema.extend({ workflow: workflowSlugSchema });

export type HiddenParams = z.output<typeof hiddenParamsSchema>;

export const applicationParamsSchema = projectParamsSchema.extend({ applicationId: z.uuid() });

export type ApplicationParams = z.output<typeof applicationParamsSchema>;

export type NewSavedView = z.output<typeof newSavedViewSchema>;

export type SaveView = z.output<typeof saveViewSchema>;

export type CreateApplication = z.output<typeof createApplicationSchema>;

export type RenameApplication = z.output<typeof renameApplicationSchema>;

/** The address of an image of a project: its banner or its icon. */
export const projectImageParamsSchema = projectParamsSchema.extend({
  kind: z.enum(PROJECT_IMAGE_KINDS),
});

export type ProjectImageParams = z.output<typeof projectImageParamsSchema>;

export type CreateProject = z.output<typeof createProjectSchema>;

export type RenameProject = z.output<typeof renameProjectSchema>;

export type SaveEnvironment = z.output<typeof saveEnvironmentSchema>;

export type ProjectImage = z.output<typeof projectImageSchema>;

/** What turns a workflow of an API of an environment on or off. */
export type WorkflowEnabledBody = z.output<typeof workflowEnabledBodySchema>;

export type ConnectionTest = z.output<typeof connectionTestSchema>;
