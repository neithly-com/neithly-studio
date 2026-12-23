# Les fichiers

L'outil sait ce qu'un fichier contient par la fin de son nom. Il lit votre code : rien d'autre ne le déclare.

| Fichier                          | Contient                                                   | Où l'outil le crée             |
| -------------------------------- | ---------------------------------------------------------- | ------------------------------ |
| `<slug>.workflow.ts`             | Un workflow                                                | Le dossier que vous choisissez |
| `<slug>.v<N>.workflow.ts`        | Une ancienne version, gardée pour les runs qui l'utilisent | À côté du workflow             |
| `<slug>.workflow.test.ts`        | Ses tests                                                  | À côté du workflow             |
| `<slug>.function.ts`             | Une fonction                                               | `functions/`                   |
| `<nom>.event.ts`                 | Un événement                                               | `events/`                      |
| `<nom>.table.ts`                 | Une table                                                  | `packages/db/src/tables/`      |
| `<nom>.module.ts`                | Un module NestJS                                           | Le dossier du module           |
| `neithly-studio.extensions.json` | Vos changements sur les routes des extensions              | La racine du projet            |

Ne supprimez pas un fichier `.v<N>.workflow.ts` tant que des runs l'utilisent.
