# Le SDK d'extension

Ce avec quoi on écrit une extension : `@repo/extension-sdk`. Seul `extension.ts` est obligatoire ; chaque contribution est dans un fichier reconnu à la fin de son nom, et exportée par défaut.

## Contributions

| Fonction          | Fichier         | Ajoute                                           |
| ----------------- | --------------- | ------------------------------------------------ |
| `defineExtension` | `extension.ts`  | L'extension : `id`, `name`, `version`            |
| `defineRoute`     | `*.route.ts`    | Une route                                        |
| `defineProvider`  | `*.provider.ts` | Une façon de connecter les gens (`kind: "auth"`) |
| `defineNode`      | `*.node.ts`     | Un nœud de l'éditeur                             |
| `defineTable`     | `*.table.ts`    | Une table                                        |
| `defineHook`      | `*.hook.ts`     | Du code branché sur une prise                    |
| `privateColumn`   |                 | Une colonne que la console cache par défaut      |

## Réglages demandés à l'installation

| Fonction                            | Demande                                      |
| ----------------------------------- | -------------------------------------------- |
| `setting.boolean()`                 | Oui ou non. Peut changer les fichiers copiés |
| `setting.choice([...])`             | Un choix dans une liste. Pareil              |
| `setting.string({ env })`           | Un texte, dans la variable `env`             |
| `setting.number({ env })`           | Un nombre, dans la variable `env`            |
| `setting.secret({ env, generate })` | Un secret, dans la variable `env`            |

`target(kind)`, dans `include`, ne copie des fichiers que dans les applications de ce type.

## Champs d'une route

| Champ        | Effet                                                       |
| ------------ | ----------------------------------------------------------- |
| `method`     | `GET`, `POST`, `PUT`, `PATCH` ou `DELETE`                   |
| `path`       | Le chemin, qui commence par `/`                             |
| `summary`    | Une ligne, affichée dans la console et le document OpenAPI  |
| `access`     | `public`, `key`, `user` ou `{ role }`                       |
| `input`      | Schémas Zod de `body`, `query`, `params`, `headers`         |
| `output`     | Le corps de chaque réponse par statut                       |
| `rateLimit`  | `{ requests, seconds }` par adresse d'appelant, puis un 429 |
| `enabled`    | Ne monte la route que si les réglages le disent             |
| `middleware` | Exécutés dans l'ordre avant `handle`                        |
| `handle`     | Répond `{ status, body, headers }`                          |

## Prises

| `at`               | Ce que ça fait                                                                |
| ------------------ | ----------------------------------------------------------------------------- |
| `api.request@1`    | Une fonction avant chaque requête : elle peut répondre à la place de la route |
| `nestjs.imports@1` | Importe un module NestJS dans l'application                                   |

## Tester

| Fonction, dans `@repo/extension-sdk/testing` | Appelle                                     |
| -------------------------------------------- | ------------------------------------------- |
| `callRoute(route, request, context)`         | Une route, avec ses contrôles, sans serveur |
| `authenticate(provider, headers, context)`   | Un fournisseur : qui appelle                |
| `callHook(hook, request, context)`           | Une prise sur `api.request@1`               |

Le README du paquet, `packages/extension-sdk/README.md`, contient les exemples.
