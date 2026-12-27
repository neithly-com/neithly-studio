// oxlint-disable unicorn/no-thenable -- `then` is a key of the format, holding an array

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseDefinition, routeAsWorkflow, validateDefinition } from "./index";

// The documents are edited as loose JSON, to break them.
// oxlint-disable-next-line typescript/no-explicit-any -- the tests reach deep into documents they break
type Json = any;

const FIXTURES = join(import.meta.dirname, "fixtures", "boutique");

function folder(name: string): Json[] {
  return readdirSync(join(FIXTURES, name)).map((file) =>
    JSON.parse(readFileSync(join(FIXTURES, name, file), "utf8")),
  );
}

/** A route that reads one order: a valid definition with it. */
function route(): Json {
  return {
    id: "get-order",
    version: 1,
    module: "orders",
    method: "GET",
    path: "/orders/:id",
    access: "key",
    input: { id: { type: "uuid" } },
    actions: [
      {
        id: "order",
        op: "db.get",
        table: "orders",
        where: { id: { ref: "input.id" } },
        or_fail: { status: 404 },
      },
    ],
    response: { ref: "order" },
  };
}

function documents(...routes: Json[]) {
  return {
    project: JSON.parse(readFileSync(join(FIXTURES, "project.json"), "utf8")),
    apps: folder("apps"),
    tables: folder("data"),
    events: folder("events"),
    workflows: folder("workflows"),
    routes,
    blocks: folder("blocks"),
  };
}

const issuesOf = (...routes: Json[]) => validateDefinition(documents(...routes));

describe("routes", () => {
  it("accepts a route made of actions, and a project with no routes at all", () => {
    expect(issuesOf(route())).toEqual([]);
    const { routes: _routes, ...before } = documents();
    expect(validateDefinition(before)).toEqual([]);
  });

  it("comes back in the definition, and reads as the workflow of one HTTP trigger", () => {
    const { definition } = parseDefinition(documents(route()));
    expect(definition?.routes.map((one) => one.id)).toEqual(["get-order"]);
    expect(routeAsWorkflow(definition!.routes[0]!)).toMatchObject({
      id: "get-order",
      trigger: { type: "http", method: "GET", path: "/orders/:id", access: "key" },
      steps: route().actions,
    });
  });

  it("keeps every optional field of a route when it reads as a workflow, and invents none", () => {
    const full = {
      ...route(),
      label: "One order",
      description: "Reads an order",
      uses: ["orders"],
      response: { ref: "order" },
    };
    expect(routeAsWorkflow(full)).toMatchObject({
      label: "One order",
      description: "Reads an order",
      module: "orders",
      uses: ["orders"],
      response: { ref: "order" },
    });
    const {
      module: _module,
      input: _input,
      access: _access,
      response: _response,
      ...bare
    } = route();
    const workflow = routeAsWorkflow(bare);
    for (const key of ["label", "description", "module", "uses", "response", "input"]) {
      expect(workflow).not.toHaveProperty(key);
    }
    expect(workflow.trigger).not.toHaveProperty("access");
  });

  it("checks the actions of a transaction in a route, as it does those of the route", () => {
    const inside = {
      ...route(),
      actions: [
        {
          id: "all",
          op: "transaction",
          steps: [{ id: "later", op: "sleep", duration: "1h" }],
        },
      ],
    };
    expect(issuesOf(inside)).toContainEqual(
      expect.objectContaining({ code: "action_not_allowed" }),
    );
  });

  it("deletes rows with a condition, and refuses a delete that would take them all", () => {
    const remove = {
      ...route(),
      id: "remove-order",
      method: "DELETE",
      actions: [
        { id: "gone", op: "db.delete", table: "orders", where: { id: { ref: "input.id" } } },
      ],
      response: { ref: "gone" },
    };
    expect(issuesOf(remove)).toEqual([]);
    remove.actions[0]!.where = {};
    expect(issuesOf(remove)).not.toEqual([]);
    remove.actions[0]!.where = { nothing: 1 };
    expect(issuesOf(remove)).toContainEqual(expect.objectContaining({ code: "unknown_column" }));
  });

  it("refuses a document that is not a route", () => {
    const issues = issuesOf({ ...route(), steps: [] });
    expect(issues.map((issue) => issue.document)).toContain("routes/get-order");
  });

  it("refuses an action that waits, loops or is replayed", () => {
    const slow = { ...route(), actions: [{ id: "pause", op: "sleep", duration: "5s" }] };
    expect(issuesOf(slow)).toContainEqual(
      expect.objectContaining({
        document: "routes/get-order",
        path: "actions.0",
        code: "action_not_allowed",
      }),
    );
    const retried = route();
    retried.actions[0].retry = { attempts: 3 };
    expect(issuesOf(retried)).toContainEqual(
      expect.objectContaining({ path: "actions.0.retry", code: "action_not_allowed" }),
    );
    const nested = route();
    nested.actions = [
      {
        id: "check",
        op: "if",
        cond: true,
        then: [{ id: "again", op: "loop", items: [], as: "one", steps: [] }],
      },
    ];
    expect(issuesOf(nested)).toContainEqual(
      expect.objectContaining({ path: "actions.0.then.0", code: "action_not_allowed" }),
    );
  });

  it("checks the actions as the steps of a workflow, with the paths of the route", () => {
    const unknown = route();
    unknown.actions[0].table = "nothing";
    expect(issuesOf(unknown)).toContainEqual(
      expect.objectContaining({
        document: "routes/get-order",
        path: "actions.0.table",
        code: "unknown_table",
      }),
    );
    const parameter = route();
    parameter.path = "/orders/:missing";
    expect(issuesOf(parameter)).toContainEqual(
      expect.objectContaining({ code: "unknown_path_param" }),
    );
  });

  it("refuses two routes, or a route and a workflow, on one path of one app", () => {
    const other = { ...route(), id: "read-order", path: "/Orders/:order/" };
    expect(issuesOf(route(), other)).toContainEqual(
      expect.objectContaining({ document: "routes/read-order", path: "path", code: "same_route" }),
    );
    const workflow = documents().workflows.find((one: Json) => one.trigger.type === "http")!;
    const taken = {
      ...route(),
      id: "taken",
      method: workflow.trigger.method,
      path: workflow.trigger.path,
    };
    expect(issuesOf(taken)).toContainEqual(expect.objectContaining({ code: "same_route" }));
  });

  it("refuses a path Express would throw on, and two routes with one id", () => {
    expect(issuesOf({ ...route(), path: "/orders/(id)" })).not.toEqual([]);
    expect(issuesOf(route(), route())).toContainEqual(
      expect.objectContaining({ code: "duplicate_id" }),
    );
  });
});
