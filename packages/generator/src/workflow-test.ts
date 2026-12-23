import type { Field, Fields, Workflow } from "@repo/definition";

import { type Place, workflowFile } from "./layout";
import { workflowClass } from "./names";
import { Imports, json } from "./source";

/** A value of the type a path parameter would take, to build a path that is valid. */
function sampleOf(field: Field): string | number | boolean {
  switch (field.type) {
    case "uuid":
      return "00000000-0000-4000-8000-000000000000";
    case "int":
    case "number":
      return 1;
    case "boolean":
      return true;
    case "datetime":
      return "2030-01-01T00:00:00.000Z";
    case "enum":
      return field.values[0] ?? "x";
    default:
      return "x";
  }
}

const isRequired = (field: Field) => !field.optional && field.default === undefined;

/**
 * What the test sends to break the input of a route: the first required field of the body or of
 * the query left out, else a path parameter that cannot be what it says (`uuid`, `int`, `number`).
 * None when nothing can be broken without knowing the business rules: then no test is written,
 * rather than one that passes whatever the code does.
 */
function refusedInput(fields: Fields, inPath: Set<string>, path: string) {
  const sample = (name: string, value?: unknown) =>
    path.replaceAll(/:(\w+)/g, (_, param: string) =>
      String(param === name ? value : sampleOf(fields[param]!)),
    );
  const missing = Object.entries(fields).find(
    ([name, field]) => !inPath.has(name) && isRequired(field),
  );
  if (missing) {
    return { path: sample(""), why: `without its field ${missing[0]}` };
  }
  const broken = Object.entries(fields).find(
    ([name, field]) => inPath.has(name) && ["uuid", "int", "number"].includes(field.type),
  );
  if (broken) {
    return { path: sample(broken[0], "not-a-value"), why: `with ${broken[0]} that is not a value` };
  }
  return undefined;
}

/**
 * The test of a workflow, beside it (`create-order.workflow.test.ts`): that the app registers it
 * and, for a route, that it refuses an input that is not valid and, when it is protected, a call
 * without the key. It runs the app as it starts, never the steps of the workflow: they need rows
 * and services the definition does not know how to make, so what they do is the project's to test.
 */
export function workflowTestSource(place: Place, workflow: Workflow) {
  const imports = new Imports();
  imports.add("vitest", "afterAll");
  imports.add("vitest", "beforeAll");
  imports.add("vitest", "describe");
  imports.add("vitest", "expect");
  imports.add("vitest", "it");
  const startApp = imports.add("#src/testing", "startApp");
  const className = imports.add(workflowFile(place, workflow.id).alias, workflowClass(workflow.id));
  const catalog = imports.add("#src/workflows/workflows.module", "WORKFLOW_CATALOG");
  imports.add("#src/workflows/workflows.module", "type WorkflowCatalog");

  const cases: string[] = [
    [
      `it("is registered by the app", () => {`,
      `const { definitions } = app.get<WorkflowCatalog>(${catalog});`,
      `expect(definitions.has(${className})).toBe(true);`,
      `});`,
    ].join("\n"),
  ];
  let setup = "";
  if (workflow.trigger.type === "http") {
    const { method, path, access } = workflow.trigger;
    const verb = method.toLowerCase();
    const fields = workflow.input ?? {};
    const inPath = new Set([...path.matchAll(/:(\w+)/g)].map(([, param]) => param!));
    const valid = path.replaceAll(/:(\w+)/g, (_, param: string) =>
      String(sampleOf(fields[param]!)),
    );
    if (access === "key") {
      cases.push(
        [
          `it("refuses a call without the key of the API", async () => {`,
          `await request(app.getHttpServer()).${verb}(${json(valid)}).expect(401);`,
          `});`,
        ].join("\n"),
      );
    }
    const refused = refusedInput(fields, inPath, path);
    if (refused) {
      // The key is given, or the guard would answer before the validation does.
      const key = access === "key" ? `.set("x-api-key", KEY)` : "";
      cases.push(
        [
          `it(${json(`refuses an input ${refused.why}`)}, async () => {`,
          `await request(app.getHttpServer()).${verb}(${json(refused.path)})${key}.send({}).expect(400);`,
          `});`,
        ].join("\n"),
      );
    }
    // A public route with nothing to break sends no request, and its lint refuses an unused import.
    if (access === "key" || refused) {
      imports.addDefault("supertest", "request");
    }
    if (access === "key") {
      setup = `const KEY = "a-key-of-the-api-for-the-tests-only-0000";\n`;
    }
  }

  const env = setup === "" ? "" : "{ env: { API_KEY: KEY } }";
  return [
    imports.toString(),
    "",
    setup,
    `describe(${json(workflow.id)}, () => {`,
    `let app: Awaited<ReturnType<typeof ${startApp}>>;`,
    `beforeAll(async () => {`,
    `app = await ${startApp}(${env});`,
    `});`,
    `afterAll(async () => {`,
    `await app.close();`,
    `});`,
    "",
    ...cases.flatMap((test) => [test, ""]),
    `});`,
  ].join("\n");
}

/**
 * The test of a module with routes, beside its Nest module (`orders.module.test.ts`): that the app
 * serves every route its workflows declare, whatever the answer (a route that is not mounted is
 * the only thing it calls a failure, known by the message of Nest: the 404 of a workflow that finds
 * no row is an answer). What a route does is the test of its workflow, and of the project.
 */
export function moduleTestSource(place: Place, workflows: Workflow[]) {
  const routes = workflows.flatMap((workflow) =>
    workflow.trigger.type === "http"
      ? [{ id: workflow.id, trigger: workflow.trigger, fields: workflow.input ?? {} }]
      : [],
  );
  if (routes.length === 0) {
    return undefined;
  }
  const imports = new Imports();
  for (const name of ["afterAll", "beforeAll", "describe", "expect", "it"]) {
    imports.add("vitest", name);
  }
  const startApp = imports.add("#src/testing", "startApp");
  imports.addDefault("supertest", "request");
  const guarded = routes.some(({ trigger }) => trigger.access === "key");
  const cases = routes.map(({ id, trigger, fields }) => {
    const path = trigger.path.replaceAll(/:(\w+)/g, (_, param: string) =>
      String(sampleOf(fields[param]!)),
    );
    const key = trigger.access === "key" ? `.set("x-api-key", KEY)` : "";
    return [
      `it(${json(`serves ${trigger.method} ${trigger.path} (${id})`)}, async () => {`,
      `const { text } = await request(app.getHttpServer()).${trigger.method.toLowerCase()}(${json(path)})${key}.send({});`,
      // Without the path, which Nest gives encoded.
      `expect(text).not.toContain(${json(`Cannot ${trigger.method} /`)});`,
      `});`,
    ].join("\n");
  });
  return [
    imports.toString(),
    "",
    guarded ? `const KEY = "a-key-of-the-api-for-the-tests-only-0000";\n` : "",
    `describe(${json(`module ${place.path ?? "root"}`)}, () => {`,
    `let app: Awaited<ReturnType<typeof ${startApp}>>;`,
    `beforeAll(async () => {`,
    `app = await ${startApp}(${guarded ? "{ env: { API_KEY: KEY } }" : ""});`,
    `});`,
    `afterAll(async () => {`,
    `await app.close();`,
    `});`,
    "",
    ...cases.flatMap((test) => [test, ""]),
    `});`,
  ].join("\n");
}
