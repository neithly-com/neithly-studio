# Appeler une autre application du projet

Les applications d'un projet partagent un secret, pour que l'une puisse appeler l'autre.

## 1. Accepter l'appel

Sur la route appelée, réservez-la aux applications avec `@ForApps()`, de `#src/apps/apps-secret.guard`.

## 2. Faire l'appel

Dans une étape de l'appelante :

```ts
import { appsHeaders, appUrl } from "#src/apps/apps";

await httpRequest({
  method: "POST",
  url: `${appUrl("notifications")}/messages`,
  headers: appsHeaders(),
  body: { team: "ops" },
});
```

L'étape échoue sur un statut d'erreur, et peut être retentée.

`pnpm bootstrap` et Dev définissent `APPS_SECRET` et `APP_URL_<ID>`. Ailleurs, c'est à vous.

## Ensuite

- [Routes et applications](../reference/routes.md)
