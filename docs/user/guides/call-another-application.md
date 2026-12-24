# Call another application of the project

The applications of a project share a secret, so that one can call another.

## 1. Accept the call

On the route called, restrict it to the applications with `@ForApps()`, from `#src/apps/apps-secret.guard`.

## 2. Make the call

In a step of the caller:

```ts
import { appsHeaders, appUrl } from "#src/apps/apps";

await httpRequest({
  method: "POST",
  url: `${appUrl("notifications")}/messages`,
  headers: appsHeaders(),
  body: { team: "ops" },
});
```

The step fails on an error status, and can be retried.

`pnpm bootstrap` and Dev set `APPS_SECRET` and `APP_URL_<ID>`. Elsewhere, you set them.

## Next

- [Routes and applications](../reference/routes.md)
