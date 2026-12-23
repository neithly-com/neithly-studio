# Créer une extension

## 1. La commencer

Depuis le dépôt de l'outil :

```bash
pnpm neithly-studio extension init <folder> --id <owner>/<name>
```

## 2. Modifier sa route

`init` y a écrit `src/hello.route.ts`. Changez ce qu'elle répond :

```ts
import { defineRoute } from "@repo/extension-sdk";

export default defineRoute({
  method: "GET",
  path: "/<name>",
  summary: "Says hello",
  access: "public",
  handle: () => ({ status: 200, body: { text: "Hello" } }),
});
```

Le chemin figure aussi dans `permissions` de `extension.json` : changez les deux ensemble.

## 3. Construire et vérifier

`init` désigne une icône qu'il ne fabrique pas : ajoutez un PNG de 256 × 256 dans `assets/icon.png`, sinon `check` dit que l'icône n'est pas un PNG de l'extension.

```bash
pnpm neithly-studio extension build <folder>
pnpm neithly-studio extension check <folder>
```

`check` dit ce qui manque avant de publier. Poussez-la ensuite sur un dépôt GitHub public et importez-la dans l'outil.

## Ensuite

- [Le SDK d'extension](../reference/extensions.md)
