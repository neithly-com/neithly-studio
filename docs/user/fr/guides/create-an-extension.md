# Créer une extension

## 1. La commencer

Depuis le dépôt de l'outil :

```bash
pnpm neithly-studio extension init <folder> --id <owner>/<name>
```

## 2. Ajouter une route

Créez-y `src/hello.route.ts` :

```ts
import { defineRoute } from "@repo/extension-sdk";

export default defineRoute({
  method: "GET",
  path: "/hello",
  access: "public",
  handle: () => ({ status: 200, body: { hello: "world" } }),
});
```

## 3. Construire et vérifier

```bash
pnpm neithly-studio extension build
pnpm neithly-studio extension check
```

`check` dit ce qui manque avant de publier. Poussez-la ensuite sur un dépôt GitHub public et importez-la dans l'outil.

## Ensuite

- [Le SDK d'extension](../reference/extensions.md)
