# Travailler soi-même sur le code

Un projet est un monorepo TypeScript comme un autre. L'outil le lit, et n'a jamais besoin d'être
celui qui l'a écrit.

## Le lancer

Il vous faut Node 26, pnpm 12 et Docker.

```bash
pnpm install
pnpm bootstrap
pnpm dev
```

`pnpm bootstrap` écrit les fichiers `.env` avec leurs propres mots de passe, démarre PostgreSQL et
Valkey dans Docker et applique les migrations. Relancez-le quand vous voulez : il garde ce qui
existe. Les autres jours, `pnpm infra:up` puis `pnpm dev` suffisent.

PostgreSQL utilise le port 5432 et Valkey le 6379 : lancez `pnpm infra:down` dans un projet avant
d'en démarrer un autre.

Chaque API sert sa documentation OpenAPI sur `/docs` ; en production, seule la clé admin l'ouvre ([environnements](environments.md)).

## Où sont les choses

| Dossier             | Contenu                                                          |
| ------------------- | ---------------------------------------------------------------- |
| `apps/<app>`        | Les applications : un dossier par module, avec ses workflows     |
| `packages/db`       | Les tables (`src/tables`), leurs migrations, les données de base |
| `packages/workflow` | Le moteur de workflows                                           |
| `packages/<module>` | Ce que plusieurs API partagent                                   |

## Conventions

L'outil reconnaît un élément à la fin du nom de son fichier : `.workflow.ts`, `.function.ts`,
`.event.ts`, `.table.ts`. Un workflow, une fonction ou un événement doit aussi être déclaré dans un
`*.module.ts`, et une table exportée par `packages/db/src/schema.ts`. L'éditeur le fait pour ce
qu'il crée, et le panneau Problèmes signale ce qui manque.

### Une colonne privée

Une colonne qui garde un secret (un hash de mot de passe, un jeton) s'enveloppe dans
`privateColumn`, importé de `@repo/db` (`../private-column` dans `packages/db` ; un module le prend dans `@repo/extension-sdk`) :

```ts
password_hash: privateColumn(text().notNull()),
```

La page Base de données la masque par défaut ; le panneau Colonnes la montre, et le choix est gardé
dans le navigateur. Un lecteur de l'outil n'en reçoit jamais le contenu. Pour les autres, et pour vos propres routes, c'est un réglage d'affichage, pas une protection : la colonne reste lue, écrite
et exportée comme les autres (une route de l'API décide qui la voit). Dans la vue formulaire d'une
table, chaque colonne propose l'étiquette **Privée** parmi ses **Options** (le « + »), qui écrit ou
retire le `privateColumn(…)` à votre place.
