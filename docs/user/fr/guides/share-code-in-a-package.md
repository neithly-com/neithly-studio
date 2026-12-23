# Partager du code dans un paquet

Un paquet contient du code que plusieurs applications utilisent.

## 1. Créer le paquet

Dans l'explorateur, faites un clic droit sur le dossier `packages`, choisissez **Nouveau fichier…** et tapez `money/package.json` : les dossiers sont créés. Faites de même pour `money/src/index.ts`, avec votre code.

```json
{
  "name": "@repo/money",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" }
}
```

## 2. L'utiliser

Dans le `package.json` de chaque application, ajoutez `"@repo/money": "workspace:*"` aux `dependencies`, puis importez `@repo/money`.

## 3. Commiter

Le paquet est installé par le commit : d'ici là, l'éditeur dit qu'il ne trouve pas `@repo/money`, et la fenêtre de commit prévient que les vérifications échoueront. Commitez quand même. L'outil réécrit `pnpm-lock.yaml` après le commit, et l'erreur disparaît.

Un paquet venu de npm se met dans les mêmes `dependencies`, avec sa version. L'interface ne l'ajoute pas encore pour vous.

## Ensuite

- [Les projets](../projects.md)
