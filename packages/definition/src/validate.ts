import type { z } from "zod";

import { checkApps, checkRoutes } from "./apps";
import { AUTOMATIC_COLUMNS, type Catalog, checkWorkflow, isReserved } from "./check-workflow";
import {
  type App,
  appSchema,
  type Block,
  blockSchema,
  type Event,
  eventSchema,
  type Project,
  projectSchema,
  type Route,
  routeSchema,
  type SharedType,
  type Table,
  tableSchema,
  typeSchema,
  type Workflow,
  workflowSchema,
} from "./documents";
import type { Fields } from "./fields";
import { checkRoute } from "./routes";
import { withSharedTypes } from "./shared-types";

/** The documents of a project, as read from the files or from the database of the platform. */
export interface Documents {
  project: unknown;
  apps: unknown[];
  tables: unknown[];
  events: unknown[];
  workflows: unknown[];
  /** Left out, none: projects written before the routes had them. */
  routes?: unknown[];
  /** Left out, none: projects written before the shared types had them. */
  types?: unknown[];
  blocks: unknown[];
}

export interface Issue {
  /** `project`, `apps/api`, `data/orders`, `workflows/create-order`… */
  document: string;
  path: string;
  code: string;
  message: string;
}

function idOf(document: unknown, index: number) {
  const { id } = (document ?? {}) as { id?: unknown };
  return typeof id === "string" ? id : `#${index}`;
}

/** The documents of a valid definition, parsed. */
export interface Definition {
  project: Project;
  apps: App[];
  tables: Table[];
  events: Event[];
  workflows: Workflow[];
  routes: Route[];
  types: SharedType[];
  blocks: Block[];
}

/** What is wrong with a definition; [] if nothing is. */
export function validateDefinition(documents: Documents): Issue[] {
  return parseDefinition(documents).issues;
}

/**
 * In two passes: each document alone, for its shape, then all together, for what only the whole
 * can tell. The second one trusts the shapes, so it waits for the first to be clean. The
 * definition comes back only when there is no issue.
 */
export function parseDefinition(documents: Documents): {
  issues: Issue[];
  definition?: Definition;
} {
  const issues: Issue[] = [];

  function parse<Schema extends z.ZodType>(schema: Schema, value: unknown, document: string) {
    const result = schema.safeParse(value);
    if (result.success) {
      return result.data as z.output<Schema>;
    }
    for (const issue of result.error.issues) {
      issues.push({
        document,
        path: issue.path.join("."),
        code: "invalid_document",
        message: issue.message,
      });
    }
    return undefined;
  }

  function parseAll<Schema extends z.ZodType>(schema: Schema, list: unknown[], folder: string) {
    return list.flatMap((value, index) => {
      const parsed = parse(schema, value, `${folder}/${idOf(value, index)}`);
      return parsed === undefined ? [] : [parsed];
    });
  }

  const project = parse(projectSchema, documents.project, "project");
  const apps: App[] = parseAll(appSchema, documents.apps, "apps");
  const tables: Table[] = parseAll(tableSchema, documents.tables, "data");
  const events: Event[] = parseAll(eventSchema, documents.events, "events");
  const workflows: Workflow[] = parseAll(workflowSchema, documents.workflows, "workflows");
  const routes: Route[] = parseAll(routeSchema, documents.routes ?? [], "routes");
  const types: SharedType[] = parseAll(typeSchema, documents.types ?? [], "types");
  const blocks: Block[] = parseAll(blockSchema, documents.blocks, "blocks");
  if (project === undefined || issues.length > 0) {
    return { issues };
  }

  /** The documents by id; two with one id would overwrite each other in generated code. */
  function index<Document extends { id: string }>(list: Document[], folder: string) {
    const byId = new Map<string, Document>();
    for (const document of list) {
      if (byId.has(document.id)) {
        issues.push({
          document: `${folder}/${document.id}`,
          path: "id",
          code: "duplicate_id",
          message: `Two documents have the id ${document.id}`,
        });
      }
      byId.set(document.id, document);
    }
    return byId;
  }

  const catalog: Catalog = {
    tables: index(tables, "data"),
    events: index(events, "events"),
    blocks: index(blocks, "blocks"),
  };
  const typesById = index(types, "types");
  // What a document uses of the shared types joins its own fields, before anything reads them.
  const resolve = <Doc extends { id: string; uses?: string[] | undefined }>(
    list: Doc[],
    folder: string,
    key: "input" | "payload",
  ) => {
    for (const document of list) {
      const say = (path: string, code: string, message: string) =>
        issues.push({ document: `${folder}/${document.id}`, path, code, message });
      const own = (document as unknown as Record<string, Fields | undefined>)[key];
      const merged = withSharedTypes(own, document.uses, typesById, say, key);
      if (merged !== undefined) {
        (document as unknown as Record<string, Fields | undefined>)[key] = merged;
      }
    }
  };
  resolve(workflows, "workflows", "input");
  resolve(routes, "routes", "input");
  resolve(events, "events", "payload");
  index(workflows, "workflows");
  index(routes, "routes");
  // A route is written as a workflow, so the two share their ids.
  for (const route of routes) {
    if (workflows.some((workflow) => workflow.id === route.id)) {
      issues.push({
        document: `routes/${route.id}`,
        path: "id",
        code: "duplicate_id",
        message: `A workflow has the id ${route.id} already`,
      });
    }
  }
  index(apps, "apps");

  const modules = new Set(
    [...tables, ...events, ...workflows, ...routes, ...blocks].flatMap((document) =>
      document.module === undefined ? [] : [document.module],
    ),
  );
  issues.push(...checkApps(apps, modules));
  // servingApp needs the main app; checkApps has reported its absence.
  if (apps.some((app) => !app.modules)) {
    issues.push(...checkRoutes(apps, workflows, routes));
  }

  for (const table of tables) {
    const report = (path: string, code: string, message: string) =>
      issues.push({ document: `data/${table.id}`, path, code, message });
    for (const [name, column] of Object.entries(table.columns)) {
      if (AUTOMATIC_COLUMNS.includes(name) || isReserved(name)) {
        report(`columns.${name}`, "reserved_name", `${name} cannot name a column`);
      }
      if (column.references && !catalog.tables.has(column.references)) {
        report(
          `columns.${name}.references`,
          "unknown_table",
          `Unknown table: ${column.references}`,
        );
      }
      if (column.references && column.type !== "uuid") {
        report(
          `columns.${name}.references`,
          "reference_not_uuid",
          "A reference holds the id of a row: it is a uuid",
        );
      }
    }
  }

  for (const workflow of workflows) {
    checkWorkflow(workflow, catalog, (path, code, message) =>
      issues.push({ document: `workflows/${workflow.id}`, path, code, message }),
    );
  }

  for (const route of routes) {
    checkRoute(route, catalog, (path, code, message) =>
      issues.push({ document: `routes/${route.id}`, path, code, message }),
    );
  }

  if (issues.length > 0) {
    return { issues };
  }
  return {
    issues,
    definition: { project, apps, tables, events, workflows, routes, types, blocks },
  };
}
