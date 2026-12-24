# Routes et applications

Ce que l'outil ajoute au code d'une API, pour dire qui peut appeler une route et pour appeler une autre application.

![La route dans le contrôleur, avec @ForKey()](../../images/fr/routes-for-key.webp)

## Décorateurs

| Décorateur                       | Se place sur             | Qui obtient une réponse                      | Sinon                       | À importer de                 |
| -------------------------------- | ------------------------ | -------------------------------------------- | --------------------------- | ----------------------------- |
| aucun                            |                          | Tout le monde                                |                             |                               |
| `@ForKey()`                      | une route                | Qui envoie `API_KEY` dans `x-api-key`        | 401                         | `#src/apps/api-key.guard`     |
| `@ForUser()`                     | une route, un contrôleur | Un utilisateur connecté                      | 401, ou 403 s'il est bloqué | `#src/apps/user.guard`        |
| `@ForUser({ roles: ["admin"] })` | une route, un contrôleur | Un utilisateur connecté qui a l'un des rôles | 401, ou 403                 | `#src/apps/user.guard`        |
| `@ForApps()`                     | une route, un contrôleur | Les autres applications du projet            | 401                         | `#src/apps/apps-secret.guard` |

`@Caller()`, sur un paramètre d'une route `@ForUser()`, donne l'utilisateur : `id`, `name` et `role`. Le nom et le rôle peuvent être `null`. Les rôles qu'une route peut nommer sont ceux de `ROLES`, ou ceux du fichier de règles de l'extension Permissions quand elle est installée.

La première route pour un utilisateur connecté que vous créez dans l'éditeur ajoute le garde et la table `auth_users`.

## Appeler une autre application

```ts
const response = await callApp("notifications", "/messages", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ team: "ops" }),
});
```

| Fonction, dans `#src/apps/apps` | Donne                                                             |
| ------------------------------- | ----------------------------------------------------------------- |
| `callApp(app, path, init)`      | La réponse de `fetch`. Un statut d'erreur ne lève rien : lisez-le |
| `appUrl(app)`                   | L'adresse de l'application                                        |
| `appsHeaders()`                 | L'en-tête qui porte `APPS_SECRET`                                 |

`callApp` et `appUrl` lèvent une erreur si l'adresse manque, `callApp` et `appsHeaders` si le secret manque. Dans une étape, utilisez `httpRequest` de `@repo/workflow/runtime` avec `appUrl` et `appsHeaders` : il ajoute la clé d'idempotence et fait échouer l'étape sur un statut d'erreur.

## Variables

| Variable       | Contient                                                              | Local            | Dev     | Staging, Production |
| -------------- | --------------------------------------------------------------------- | ---------------- | ------- | ------------------- |
| `API_KEY`      | La clé des routes protégées                                           | `pnpm bootstrap` | L'outil | Vous                |
| `APPS_SECRET`  | Le secret que les applications partagent                              | `pnpm bootstrap` | L'outil | Vous                |
| `APP_URL_<ID>` | L'adresse d'une application : `billing-api` lit `APP_URL_BILLING_API` | `pnpm bootstrap` | L'outil | Vous                |

Une clé ou un secret a 32 caractères ou plus : `openssl rand -hex 32` en fait un. Sans eux, les routes qui les demandent refusent tous les appels.
