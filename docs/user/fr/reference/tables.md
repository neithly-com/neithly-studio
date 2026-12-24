# Les tables

Une table est une table Drizzle dans `packages/db/src/tables/<nom>.table.ts`, listée dans `packages/db/src/schema.ts`.

![Les tables d'un projet sur la page Base de données](../../images/fr/tables-database.webp)

## Ce que l'outil ajoute

| Vous écrivez              | Effet                                                             | À importer depuis |
| ------------------------- | ----------------------------------------------------------------- | ----------------- |
| `privateColumn(text())`   | La console cache la colonne par défaut. L'API la renvoie toujours | `@repo/db`        |
| `seed(db)` dans `seed.ts` | Les données d'exemple du projet, écrites par une réinitialisation | `@repo/db`        |
| `ROLES` dans `roles.ts`   | Les rôles qu'un utilisateur connecté peut avoir                   | `@repo/db`        |

## La table des utilisateurs

`auth_users` arrive avec la première route réservée à un utilisateur connecté.

| Colonne     | Contient                                       |
| ----------- | ---------------------------------------------- |
| `id`        | L'identifiant donné par le module de connexion |
| `provider`  | Le module qui a reconnu la personne            |
| `name`      | Le nom à afficher                              |
| `role`      | Un des `ROLES`, ou rien                        |
| `blocked`   | Une personne bloquée est refusée               |
| `createdAt` | Son premier appel                              |

Pour fermer la porte à quelqu'un, bloquez la personne : une ligne supprimée revient à son prochain appel.
