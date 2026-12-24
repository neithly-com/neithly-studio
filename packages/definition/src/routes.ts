import { type Report, type Catalog, checkWorkflow } from "./check-workflow";
import type { Route, Workflow } from "./documents";
import type { Step } from "./steps";

/** What a request can do: a route is not durable, so nothing in it waits, loops or is replayed. */
const ALLOWED = new Set([
  "db.get",
  "db.insert",
  "db.update",
  "db.delete",
  "http.request",
  "transaction",
  "code",
]);
const ALLOWED_MORE = new Set(["custom", "if", "fail"]);

/**
 * The route as the workflow of one HTTP trigger, which is how its actions are checked and, until
 * the generator writes routes of their own, written (ADR 0045).
 */
export function routeAsWorkflow(route: Route): Workflow {
  return {
    id: route.id,
    version: route.version,
    ...(route.label === undefined ? {} : { label: route.label }),
    ...(route.description === undefined ? {} : { description: route.description }),
    ...(route.module === undefined ? {} : { module: route.module }),
    trigger: {
      type: "http",
      method: route.method,
      path: route.path,
      ...(route.access === undefined ? {} : { access: route.access }),
    },
    ...(route.input === undefined ? {} : { input: route.input }),
    ...(route.uses === undefined ? {} : { uses: route.uses }),
    steps: route.actions,
    ...(route.response === undefined ? {} : { response: route.response }),
  };
}

/** Checks one route against the rest of the definition. */
export function checkRoute(route: Route, catalog: Catalog, report: Report) {
  const path = (where: string) => where.replace(/^steps/, "actions").replace(/^trigger\./, "");
  checkWorkflow(routeAsWorkflow(route), catalog, (where, code, message) =>
    report(path(where), code, message),
  );

  function visit(list: Step[], where: string) {
    list.forEach((step, index) => {
      const here = `${where}.${index}`;
      if (!ALLOWED.has(step.op) && !ALLOWED_MORE.has(step.op)) {
        report(
          here,
          "action_not_allowed",
          `A route has no ${step.op} action: a request is not durable`,
        );
      }
      for (const key of ["retry", "on_failure", "undo"]) {
        if ((step as unknown as Record<string, unknown>)[key] !== undefined) {
          report(
            `${here}.${key}`,
            "action_not_allowed",
            `A route does not ${key}: a request is not durable`,
          );
        }
      }
      if ("steps" in step && step.op === "transaction") {
        visit(step.steps, `${here}.steps`);
      }
      if (step.op === "if") {
        visit(step.then, `${here}.then`);
        visit(step.else ?? [], `${here}.else`);
      }
    });
  }
  visit(route.actions, "actions");
}
