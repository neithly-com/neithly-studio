# Les variables

Les variables qu'une API lit, dans son `.env`. `pnpm bootstrap` écrit celles qu'il faut sur votre machine.

| Variable                      | Contient                                                     | Sans elle                           |
| ----------------------------- | ------------------------------------------------------------ | ----------------------------------- |
| `PORT`                        | Le port sur lequel l'API écoute                              | 3000                                |
| `LOG_LEVEL`                   | La quantité de journaux                                      | `info`                              |
| `DATABASE_URL`                | La base PostgreSQL                                           | l'API ne démarre pas                |
| `VALKEY_URL`                  | Le Valkey des files                                          | l'API ne démarre pas                |
| `VALKEY_PREFIX`               | Le début des clés, quand des projets partagent un Valkey     | `bull`                              |
| `API_KEY`                     | La clé des routes protégées                                  | elles refusent tous les appels      |
| `APPS_SECRET`                 | Le secret que les applications partagent                     | les routes `@ForApps` refusent tout |
| `APP_URL_<ID>`                | L'adresse d'une autre application                            | l'appeler échoue                    |
| `ADMIN_API_KEY`               | La clé de l'API d'administration que l'outil lit             | l'API d'administration est fermée   |
| `ADMIN_DATA_WRITES`           | `on` ou `off` : l'API d'administration écrit des lignes      | actif en développement seulement    |
| `ADMIN_TEST_MODE`             | `on` ou `off` : le mode test, qui peut réinitialiser la base | actif en développement seulement    |
| `API_DOCS`                    | `on` ou `off` : `/swagger` répond à tout le monde            | activé en développement seulement   |
| `RUN_RETENTION_DAYS`          | Combien de jours les runs finis sont gardés ; `0` garde tout | 90                                  |
| `APP_COMMIT`                  | Le commit qui tourne                                         | lu avec git en développement        |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Où envoyer les traces et les journaux                        | nulle part                          |

Une clé ou un secret a 32 à 512 caractères visibles, sans espace. Ne commitez jamais un fichier `.env`.
