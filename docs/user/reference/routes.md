# Routes and applications

What the tool adds to the code of an API, to say who may call a route and to call another application.

![The route in the controller, with @ForKey()](../images/en/routes-for-key.webp)

## Decorators

| Decorator                        | Goes on               | Who gets an answer                     | Otherwise              | Import from                   |
| -------------------------------- | --------------------- | -------------------------------------- | ---------------------- | ----------------------------- |
| none                             |                       | Anyone                                 |                        |                               |
| `@ForKey()`                      | a route               | Who sends `API_KEY` in `x-api-key`     | 401                    | `#src/apps/api-key.guard`     |
| `@ForUser()`                     | a route, a controller | A signed-in user                       | 401, or 403 if blocked | `#src/apps/user.guard`        |
| `@ForUser({ roles: ["admin"] })` | a route, a controller | A signed-in user with one of the roles | 401, or 403            | `#src/apps/user.guard`        |
| `@ForApps()`                     | a route, a controller | The other applications of the project  | 401                    | `#src/apps/apps-secret.guard` |

`@Caller()`, on a parameter of a `@ForUser()` route, gives the user: `id`, `name` and `role`. The name and the role can be `null`. The roles a route may name are those of `ROLES`, or of the rules file of the Permissions extension when it is installed.

The first route for a signed-in user that you create in the editor adds the guard and the table `auth_users`.

## Calling another application

```ts
const response = await callApp("notifications", "/messages", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ team: "ops" }),
});
```

| Function, in `#src/apps/apps` | Gives                                                            |
| ----------------------------- | ---------------------------------------------------------------- |
| `callApp(app, path, init)`    | The response of `fetch`. An error status does not throw: read it |
| `appUrl(app)`                 | The address of the application                                   |
| `appsHeaders()`               | The header that carries `APPS_SECRET`                            |

`callApp` and `appUrl` throw if the address is not set, `callApp` and `appsHeaders` if the secret is not. In a step, use `httpRequest` of `@repo/workflow/runtime` with `appUrl` and `appsHeaders`: it adds the idempotency key and fails the step on an error status.

## Variables

| Variable       | Holds                                                                    | Local            | Dev      | Staging, Production |
| -------------- | ------------------------------------------------------------------------ | ---------------- | -------- | ------------------- |
| `API_KEY`      | The key of the protected routes                                          | `pnpm bootstrap` | The tool | You                 |
| `APPS_SECRET`  | The secret the applications share                                        | `pnpm bootstrap` | The tool | You                 |
| `APP_URL_<ID>` | The address of an application: `billing-api` reads `APP_URL_BILLING_API` | `pnpm bootstrap` | The tool | You                 |

A key or a secret has 32 characters or more: `openssl rand -hex 32` makes one. Without it, the routes that ask for it refuse every call.
