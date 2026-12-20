## The routes made of actions

`packages/definition`, `routes/<id>.json` (ADR 0045).

| Cond. | Expected                                                                                                                                        | Status and test                            |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| N     | A route of actions is valid, and so is a project with no route. It comes back in the definition, and reads as the workflow of one HTTP trigger. | covered: `definition/routes.test.ts`       |
| B     | Two routes, or a route and a workflow, on one path of one app (case, final slash and parameter names aside) are refused.                        | covered: `definition/routes.test.ts`       |
| I     | An action that waits, loops, retries or undoes, an unknown table, an unknown path parameter, a path Express would throw on, a duplicate id.     | covered: `definition/routes.test.ts`       |
| N     | A workflow, a route or an event uses shared types: their fields join its input or payload, before the checks; a project with no type is valid.  | covered: `definition/shared-types.test.ts` |
| I     | A type that does not exist, a field named by two types or by a type and the document, two types with one id, an invalid field: refused.         | covered: `definition/shared-types.test.ts` |
| N     | A shared type is written as a schema and its type, in the app of its module, or in the package of its module when apps use it together.         | covered: `generator/generator.test.ts`     |
