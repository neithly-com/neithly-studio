# Extension SDK

What an extension is written with: `@repo/extension-sdk`. `extension.ts` is the only file required; each contribution is in a file found by the end of its name, exported by default.

## Contributions

| Function          | File            | Adds                                    |
| ----------------- | --------------- | --------------------------------------- |
| `defineExtension` | `extension.ts`  | The extension: `id`, `name`, `version`  |
| `defineRoute`     | `*.route.ts`    | A route                                 |
| `defineProvider`  | `*.provider.ts` | A way to sign users in (`kind: "auth"`) |
| `defineNode`      | `*.node.ts`     | A node of the editor                    |
| `defineTable`     | `*.table.ts`    | A table                                 |
| `defineHook`      | `*.hook.ts`     | Code plugged into a hook point          |
| `privateColumn`   |                 | A column the console hides by default   |

## Settings asked at install

| Function                            | Asks for                                     |
| ----------------------------------- | -------------------------------------------- |
| `setting.boolean()`                 | Yes or no. May change which files are copied |
| `setting.choice([...])`             | One of a list. Same                          |
| `setting.string({ env })`           | A text, in the variable `env`                |
| `setting.number({ env })`           | A number, in the variable `env`              |
| `setting.secret({ env, generate })` | A secret, in the variable `env`              |

`target(kind)`, in `include`, copies files only into applications of that kind.

## Fields of a route

| Field        | Effect                                                  |
| ------------ | ------------------------------------------------------- |
| `method`     | `GET`, `POST`, `PUT`, `PATCH` or `DELETE`               |
| `path`       | The path, starting with `/`                             |
| `summary`    | One line, shown in the console and the OpenAPI document |
| `access`     | `public`, `key`, `user` or `{ role }`                   |
| `input`      | Zod schemas of `body`, `query`, `params`, `headers`     |
| `output`     | The body of each answer by status                       |
| `rateLimit`  | `{ requests, seconds }` by caller address, then a 429   |
| `enabled`    | Mounts the route only when the settings say so          |
| `middleware` | Run in order before `handle`                            |
| `handle`     | Answers `{ status, body, headers }`                     |

## Hook points

| `at`               | What it does                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `api.request@1`    | A function before each request: it may answer in place of the route |
| `nestjs.imports@1` | Imports a NestJS module into the application                        |

## Testing

| Function, in `@repo/extension-sdk/testing` | Calls                               |
| ------------------------------------------ | ----------------------------------- |
| `callRoute(route, request, context)`       | A route, with its checks, no server |
| `authenticate(provider, headers, context)` | A provider: who is calling          |
| `callHook(hook, request, context)`         | A hook at `api.request@1`           |

The README of the package, `packages/extension-sdk/README.md`, has the examples.
