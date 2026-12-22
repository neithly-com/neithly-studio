import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  checkNewEvent,
  checkNewFunction,
  checkNewModule,
  checkNewTable,
  checkNewWorkflow,
  controllerOf,
  createEvent,
  applyChanges,
  controllerFilesOf,
  createFunction,
  createModule,
  createTable,
  createWorkflow,
  decoratorPathOf,
  editWorkflow,
  guardPathOf,
  isEngineModule,
  kindOfPath,
  NEW_COLUMN_TYPES,
  NEW_FIELD_TYPES,
  NEW_ROUTE_ACCESSES,
  NEW_ROUTE_METHODS,
  readFile,
  type NewColumn,
  type NewEvent,
  type NewFieldType,
  type NewTable,
  type NewWorkflow,
  SCHEMA_PATH,
  servesKey,
  servesOperations,
  slugOf,
  tableReferenceOf,
  type WrittenFile,
} from "@repo/element-index";
import { z } from "zod";

import { ApiError, type Api } from "#src/api";
import {
  formatted,
  headOf,
  orMissing,
  problemsOf,
  readShown,
  repository,
  type Shown,
} from "#src/files";
import { respond } from "#src/respond";

const projectId = z.uuid().describe("The id of the project, from list_projects");
const branch = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._/-]+$/)
  .describe("The name of a branch, from list_branches");
const folder = z
  .string()
  .min(1)
  .max(1024)
  .refine((value) => !value.startsWith("/") && !value.split("/").includes(".."))
  .describe("A folder under the source of an application, e.g. apps/api/src/orders");

/** The source of the application of `folder`: `apps/api/src`; undefined outside one. */
const sourceOf = (path: string) => /^apps\/[^/]+\/src(?=\/|$)/.exec(path)?.[0];

const parent = (path: string) => path.slice(0, path.lastIndexOf("/"));
const base = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const triggerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("http"),
    method: z.enum(NEW_ROUTE_METHODS),
    path: z.string().min(1).max(500).describe("e.g. /orders/:id/ship"),
    status: z.union([z.literal(200), z.literal(201), z.literal(202), z.literal(204)]).optional(),
    access: z.enum(NEW_ROUTE_ACCESSES).optional(),
  }),
  z.object({
    type: z.literal("event"),
    event: z
      .string()
      .min(1)
      .describe("The name of an event of the application, e.g. order.shipped"),
  }),
]);

interface IndexElement {
  kind: string;
  path: string;
  name?: string;
  declaredAs?: string;
  columns?: { name: string; type: string; array?: boolean }[];
}

/**
 * What the dialogs "new workflow / event / function / table" of the editor do, for the assistant
 * (ADR 0050): the generators of `@repo/element-index` write the files where the project's
 * conventions want them, all or none, as drafts; each file is formatted, and the checks of the
 * editor read it again, so that the answer lists what is wrong.
 */
export function registerElementTools(server: McpServer, api: Api, { writes }: { writes: boolean }) {
  if (!writes) return;

  function define(
    name: string,
    description: string,
    shape: z.ZodRawShape,
    run: (input: never) => Promise<unknown>,
  ) {
    server.registerTool(
      name,
      {
        description: `${description} Saves drafts of the branch (commit them with commit_changes); needs the role Developer or Admin.`,
        inputSchema: shape,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      (input) => respond(() => run(input as never)),
    );
  }

  /** The module nearest `at`, from it up to the source, as the editor's new-element window finds it. */
  async function nearestModule(project: string, name: string, at: string) {
    const root = sourceOf(at);
    if (root === undefined) {
      throw new ApiError(
        `${at} is not in an application: choose a folder under apps/<application>/src`,
      );
    }
    const drafts = (await api.get(`${repository(project)}/drafts`, { branch: name })) as {
      drafts: { path: string; kind: string }[];
    };
    const added = drafts.drafts.filter((draft) => draft.kind === "added");
    const deleted = new Set(
      drafts.drafts.filter((draft) => draft.kind === "deleted").map((draft) => draft.path),
    );
    for (let here = at; ; here = parent(here)) {
      const tree = await orMissing<{ entries: { type: string; path: string }[] }>(
        api.get(`${repository(project)}/tree`, { branch: name, path: here }),
      );
      const modules = [
        ...(tree?.entries ?? []).flatMap((entry) => (entry.type === "file" ? [entry.path] : [])),
        ...added.flatMap((draft) => (parent(draft.path) === here ? [draft.path] : [])),
      ]
        .filter(
          (path) => path.endsWith(".module.ts") && !deleted.has(path) && !isEngineModule(path),
        )
        .toSorted((a, b) => base(a).localeCompare(base(b)));
      const found =
        modules.find((path) => path === `${here}/${base(here)}.module.ts`) ?? modules[0];
      if (found) {
        const shown = await readShown(api, project, name, found);
        if (!shown) throw new ApiError(`${found} is not a text file the tool can read`);
        return { path: found, shown };
      }
      if (here === root) {
        throw new ApiError(
          `No module in ${at} up to ${root}: nothing would provide the new element`,
        );
      }
    }
  }

  /**
   * The tables and events of a branch as the editor shows them. The index reads committed code
   * only: the files drafted since are read here and take its place, or a table and the relation
   * that points at it would need a commit between them.
   */
  async function elements(project: string, name: string): Promise<IndexElement[]> {
    const [index, { drafts }] = await Promise.all([
      api.get(`${repository(project)}/index`, { branch: name }) as Promise<{
        elements: IndexElement[];
      }>,
      api.get(`${repository(project)}/drafts`, { branch: name }) as Promise<{
        drafts: { path: string }[];
      }>,
    ]);
    const changed = drafts
      .map((draft) => draft.path)
      .filter((path) => ["table", "event"].includes(kindOfPath(path) ?? ""));
    const drafted = await Promise.all(
      changed.map(async (path) => {
        const shown = await readShown(api, project, name, path);
        return shown ? (readFile(path, shown.text).elements as IndexElement[]) : [];
      }),
    );
    return [
      ...index.elements.filter((element) => !changed.includes(element.path)),
      ...drafted.flat(),
    ];
  }

  /** Saves what a creation wrote, all or none, formatted: an added file from the head, a changed one from what was read. */
  async function save(
    project: string,
    name: string,
    files: readonly WrittenFile[],
    read: ReadonlyMap<string, Shown>,
  ) {
    const head = await headOf(api, project, name);
    const written = await Promise.all(
      files.map(async (file) => ({
        ...file,
        text: await formatted(api, project, name, file.path, file.text),
      })),
    );
    await api.send("PUT", `${repository(project)}/drafts/batch`, {
      branch: name,
      drafts: written.map((file) => {
        const was = read.get(file.path);
        return file.added || !was
          ? { path: file.path, content: file.text, base: head, baseSha: null }
          : {
              path: file.path,
              content: file.text,
              base: was.base,
              baseSha: was.baseSha,
              previous: was.previous,
            };
      }),
    });
    return {
      saved: written.map((file) => ({ path: file.path, added: file.added })),
      problems: written.flatMap((file) =>
        problemsOf(file.path, file.text).map((problem) => ({ path: file.path, ...problem })),
      ),
    };
  }

  const refused = (creation: { refused: string } | { files: WrittenFile[] }) => {
    if ("refused" in creation) throw new ApiError(creation.refused);
    return creation.files;
  };

  define(
    "create_table",
    'Creates a table: a file in packages/db/src/tables, listed in the schema; the migration is written when you commit. `id` (the key) and `created_at` are added for you. Column types: string, int, decimal, number, boolean, uuid, date, datetime, enum (give `values`), relation (give `references`, the name of another table). Example: {projectId, branch, name: "shipments", columns: [{name: "status", type: "enum", values: ["pending", "sent"], default: "pending"}, {name: "order_id", type: "relation", references: "orders"}, {name: "carrier", type: "string", optional: true}]}.',
    {
      projectId,
      branch,
      name: z
        .string()
        .min(1)
        .max(63)
        .describe("The name in the database, snake_case, e.g. shipments"),
      columns: z
        .array(
          z.object({
            name: z.string().min(1).max(63),
            type: z.enum(NEW_COLUMN_TYPES),
            optional: z.boolean().optional(),
            default: z
              .union([z.boolean(), z.string(), z.number()])
              .optional()
              .describe("`now` for a date or datetime"),
            values: z.array(z.string()).optional(),
            references: z
              .string()
              .optional()
              .describe("For a relation: the name of the table pointed at"),
            array: z.boolean().optional(),
            unique: z.boolean().optional().describe("No two rows hold the same value"),
          }),
        )
        .max(100),
      indexes: z
        .array(
          z.object({
            kind: z.enum(["unique", "index"]),
            columns: z.array(z.string()).min(1).max(32),
            name: z.string().max(63).optional(),
          }),
        )
        .max(20)
        .optional()
        .describe("Uniqueness or indexes over columns of the table"),
    },
    async ({
      projectId: project,
      branch: name,
      name: table,
      columns,
      indexes = [],
    }: {
      projectId: string;
      branch: string;
      name: string;
      indexes?: { kind: "unique" | "index"; columns: string[]; name?: string }[];
      columns: (Omit<NewColumn, "references" | "default"> & {
        references?: string;
        default?: boolean | string | number;
        unique?: boolean;
      })[];
    }) => {
      const known = await elements(project, name);
      const tables = known.flatMap((element) => {
        if (element.kind !== "table") return [];
        const reference = tableReferenceOf({
          name: element.name!,
          declaredAs: element.declaredAs!,
          path: element.path,
          columns: element.columns ?? [],
        });
        return reference ? [reference] : [];
      });
      const spec: NewTable = {
        name: table,
        columns: columns.map(({ references, default: given, ...asked }) => {
          const rest = { ...asked };
          delete rest.unique;
          // The generator takes a number as it is typed, in a text.
          const column: NewColumn = {
            ...rest,
            ...(given === undefined
              ? {}
              : { default: typeof given === "number" ? String(given) : given }),
          };
          if (references === undefined) return column;
          const target = tables.find((candidate) => candidate.name === references);
          if (!target) {
            throw new ApiError(
              `No table named ${references} with a key id: tables are ${tables.map((item) => item.name).join(", ") || "none yet"}`,
            );
          }
          return { ...column, references: target };
        }),
      };
      const refusal = checkNewTable(spec);
      if (refusal) throw new ApiError(refusal);
      const schema = await readShown(api, project, name, SCHEMA_PATH);
      if (!schema)
        throw new ApiError(
          `${SCHEMA_PATH} is missing: the project has no schema file to list the table in`,
        );
      const files = refused(createTable(spec, { path: SCHEMA_PATH, text: schema.text }));
      // The constraints are added to the file as the table editor of the console adds them.
      const written = files.find((file) => file.path.endsWith(".table.ts"))!;
      const edits = [
        ...columns.flatMap((column) =>
          column.unique
            ? [{ kind: "column-unique" as const, table: 0, column: column.name, unique: true }]
            : [],
        ),
        ...indexes.map((index) => ({ kind: "index-add" as const, table: 0, index })),
      ];
      for (const edit of edits) {
        const result = editWorkflow(written.path, written.text, edit);
        if ("refused" in result) throw new ApiError(result.refused);
        written.text = applyChanges(written.text, result.changes);
      }
      return save(project, name, files, new Map([[SCHEMA_PATH, schema]]));
    },
  );

  define(
    "create_event",
    'Creates an event (a fact with a name and a payload) in the `events/` folder next to `folder`, and lists it in the nearest module. Field types: string, int, number, boolean, uuid, date, datetime, enum (give `values`), object. Example: {projectId, branch, folder: "apps/api/src/orders", name: "order.shipped", fields: [{name: "orderId", type: "uuid"}]}.',
    {
      projectId,
      branch,
      folder,
      name: z
        .string()
        .min(1)
        .max(100)
        .describe("Words separated by dots, lowercase: order.shipped"),
      description: z.string().max(500).optional(),
      fields: z
        .array(
          z.object({
            name: z.string().min(1).max(100),
            type: z.enum(Object.keys(NEW_FIELD_TYPES) as [NewFieldType, ...NewFieldType[]]),
            values: z.array(z.string()).optional(),
          }),
        )
        .max(50),
    },
    async ({
      projectId: project,
      branch: name,
      folder: at,
      name: eventName,
      description,
      fields,
    }: {
      projectId: string;
      branch: string;
      folder: string;
      name: string;
      description?: string;
      fields: NewEvent["fields"];
    }) => {
      const event: NewEvent = {
        folder: at,
        name: eventName,
        ...(description ? { description } : {}),
        fields,
      };
      const refusal = checkNewEvent(event);
      if (refusal) throw new ApiError(refusal);
      const taken = (await elements(project, name)).find(
        (element) => element.kind === "event" && element.name === eventName,
      );
      if (taken) throw new ApiError(`An event named ${eventName} exists already, in ${taken.path}`);
      const module = await nearestModule(project, name, at);
      const files = refused(createEvent(event, { path: module.path, text: module.shown.text }));
      return save(project, name, files, new Map([[module.path, module.shown]]));
    },
  );

  define(
    "create_module",
    'Makes a folder of an application a NestJS module, listed in the imports of the nearest module above it: the elements then created in the folder go in it. Example: {projectId, branch, folder: "apps/api/src/billing"}.',
    { projectId, branch, folder },
    async ({
      projectId: project,
      branch: name,
      folder: at,
    }: {
      projectId: string;
      branch: string;
      folder: string;
    }) => {
      const refusal = checkNewModule(at);
      if (refusal) throw new ApiError(refusal);
      const above = await nearestModule(project, name, parent(at));
      const listed = { path: above.path, text: above.shown.text };
      const read = new Map<string, Shown>([[above.path, above.shown]]);
      const controllers = [];
      for (const path of controllerFilesOf(listed)) {
        const shown = await readShown(api, project, name, path);
        if (!shown) continue;
        read.set(path, shown);
        controllers.push({ path, text: shown.text });
      }
      const files = refused(createModule(at, listed, controllers));
      return save(project, name, files, read);
    },
  );

  define(
    "create_function",
    'Creates a function (reusable steps) in the `functions/` folder next to `folder`, and lists it in the nearest module. Example: {projectId, branch, folder: "apps/api/src/orders", slug: "send-reminders"}.',
    {
      projectId,
      branch,
      folder,
      slug: z.string().min(1).max(100).describe("Lowercase words with dashes: send-reminders"),
    },
    async ({
      projectId: project,
      branch: name,
      folder: at,
      slug,
    }: {
      projectId: string;
      branch: string;
      folder: string;
      slug: string;
    }) => {
      const fn = { folder: at, slug };
      const refusal = checkNewFunction(fn);
      if (refusal) throw new ApiError(refusal);
      const module = await nearestModule(project, name, at);
      const files = refused(createFunction(fn, { path: module.path, text: module.shown.text }));
      return save(project, name, files, new Map([[module.path, module.shown]]));
    },
  );

  define(
    "create_workflow",
    'Creates a workflow in `folder`: its file, its class in the providers of the nearest module and, for an HTTP trigger, its route in the controller of that module. The trigger is a request (`http`: method, path, optional status and access `key`|`public`) or an event of the same application (`event`: its name, from read_index). Example: {projectId, branch, folder: "apps/api/src/orders", name: "Ship order", trigger: {type: "http", method: "POST", path: "/orders/:id/ship"}}. Then fill its steps with write_file, following the conventions of the guide.',
    {
      projectId,
      branch,
      folder,
      name: z.string().min(1).max(200).describe("What the console shows, e.g. Ship order"),
      slug: z
        .string()
        .max(100)
        .optional()
        .describe("Lowercase words with dashes; made from the name when left out"),
      trigger: triggerSchema,
    },
    async ({
      projectId: project,
      branch: name,
      folder: at,
      name: label,
      slug,
      trigger,
    }: {
      projectId: string;
      branch: string;
      folder: string;
      name: string;
      slug?: string;
      trigger: z.output<typeof triggerSchema>;
    }) => {
      const root = sourceOf(at);
      if (root === undefined)
        throw new ApiError(
          `${at} is not in an application: choose a folder under apps/<application>/src`,
        );
      let newTrigger: NewWorkflow["trigger"];
      if (trigger.type === "http") {
        newTrigger = {
          type: "http",
          method: trigger.method,
          path: trigger.path,
          status: trigger.status,
          access: trigger.access,
        };
      } else {
        const app = root.slice(0, -"/src".length);
        const events = (await elements(project, name)).filter(
          (element) =>
            element.kind === "event" &&
            element.path.startsWith(`${app}/`) &&
            element.name !== undefined &&
            element.declaredAs !== undefined,
        );
        const found = events.find((element) => element.name === trigger.event);
        if (!found) {
          throw new ApiError(
            `No event named ${trigger.event} in ${app}: events are ${events.map((event) => event.name).join(", ") || "none yet"}; create it with create_event`,
          );
        }
        newTrigger = {
          type: "event",
          event: { name: found.name!, variable: found.declaredAs!, path: found.path },
        };
      }
      const workflow: NewWorkflow = {
        folder: at,
        slug: slug ?? slugOf(label),
        name: label,
        trigger: newTrigger,
      };
      const refusal = checkNewWorkflow(workflow);
      if (refusal) throw new ApiError(refusal);
      const module = await nearestModule(project, name, at);
      const place =
        workflow.trigger.type === "http"
          ? controllerOf({ path: module.path, text: module.shown.text })
          : undefined;
      if (place && "refused" in place) throw new ApiError(place.refused);
      const controller = place ? await readShown(api, project, name, place.path) : undefined;
      const decorator = place
        ? await readShown(api, project, name, decoratorPathOf(workflow.folder))
        : undefined;
      const guard = await readShown(api, project, name, guardPathOf(workflow.folder));
      const files = refused(
        createWorkflow(
          workflow,
          { path: module.path, text: module.shown.text },
          place && { ...place, text: controller?.text },
          {
            documented: decorator !== undefined && servesOperations(decorator.text),
            keyed: guard !== undefined && servesKey(guard.text),
          },
        ),
      );
      const read = new Map<string, Shown>([[module.path, module.shown]]);
      if (place && controller) read.set(place.path, controller);
      return save(project, name, files, read);
    },
  );
}
