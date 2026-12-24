# Les workflows

Ce que l'outil ajoute pour écrire un workflow. `packages/workflow/README.md`, dans votre projet, explique le comportement de chaque élément.

## Déclarer

| Vous écrivez                             | Cela déclare                                          | À importer depuis                   |
| ---------------------------------------- | ----------------------------------------------------- | ----------------------------------- |
| `@Workflow({ slug, trigger, input })`    | Un workflow, en classe listée dans son module         | `#src/workflows/workflow.decorator` |
| `defineWorkflow({ slug, trigger, run })` | La même chose, en fonction                            | `@repo/workflow`                    |
| `@WorkflowFunction({ slug })`            | Une fonction : des étapes que des workflows partagent | `@repo/workflow`                    |
| `defineEvent(name, schema)`              | Un événement et la forme de son contenu               | `@repo/workflow`                    |

## Réglages de `@Workflow`

| Réglage             | Effet                                                             | Par défaut  |
| ------------------- | ----------------------------------------------------------------- | ----------- |
| `slug`              | Le nom du workflow dans le projet, unique                         | obligatoire |
| `trigger`           | `http`, `event` (`event`), `cron` (`schedule`, `timezone`)        | obligatoire |
| `input`             | Le schéma Zod de ce qu'un run reçoit                              | obligatoire |
| `name`              | Ce que la console affiche                                         | le slug     |
| `version`           | À augmenter quand un changement casserait les runs en cours       | 1           |
| `rollbackOnFailure` | Un run en échec annule ce que ses étapes ont fait                 | `true`      |
| `oneAtATime`        | `true`, ou un champ de l'entrée (`"order.id"`) : un run à la fois | `false`     |
| `maxSteps`          | Le plus d'étapes dans un run                                      | 10 000      |
| `maxEventChain`     | La plus longue chaîne de runs qui se lancent l'un l'autre         | 20          |

## Dans un workflow

| Vous appelez                              | Effet                                                            |
| ----------------------------------------- | ---------------------------------------------------------------- |
| `@Step(settings)`                         | La méthode est une étape : enregistrée, pas refaite à la reprise |
| `step(key, fn, settings)`                 | Une petite étape écrite sur place                                |
| `sleep(duration, { key })`                | Met le run en pause                                              |
| `waitFor(event, { match, timeout, key })` | Attend un événement ; `null` après le délai                      |
| `emit(event, content)`                    | Émet un événement                                                |
| `launch(slug, input)`                     | Lance un autre workflow et continue                              |
| `group(name, fn)`                         | Nomme un bloc ; `rollback` à l'intérieur n'annule que ses étapes |
| `transaction(name, fn)`                   | Ses étapes écrivent ensemble, ou pas du tout                     |
| `lock(scope, value)`                      | Dans une transaction : attend son tour sur une valeur            |
| `rollback({ scope })`                     | Dans un `catch` : annule les étapes du bloc, ou du run           |
| `stepInfo()`                              | Dans une étape : `idempotencyKey` et `attempt`                   |
| `stepAwareDb(db)`                         | La base qui écrit dans la transaction de l'étape en cours        |
| `masked(value)`                           | La valeur avec ses secrets cachés, comme le journal l'affiche    |
| `httpRequest(request)`                    | Un appel HTTP d'une étape (`@repo/workflow/runtime`)             |

Une durée s'écrit `300ms`, `5s`, `10m`, `2h` ou `7d`.

## Réglages d'une étape

| Réglage         | Effet                                                              | Par défaut                |
| --------------- | ------------------------------------------------------------------ | ------------------------- |
| `attempts`      | Combien de fois l'étape est tentée                                 | 1                         |
| `backoff`       | Le délai avant le deuxième essai, doublé ensuite                   | 1 s                       |
| `transactional` | L'étape et son enregistrement sont validés ensemble                | `false`                   |
| `onFailure`     | `{ action: "skip", value }` continue avec `value`                  | l'erreur remonte          |
| `undo`          | La méthode qui annule l'étape (`@Step` seulement)                  | rien à annuler            |
| `key`           | La clé de l'étape dans le journal                                  | le nom de la méthode      |
| `input`         | Ce que le journal montre de ses arguments ; `false` ne montre rien | arguments, secrets cachés |

![Une étape transactionnelle dans la vue Code](../../images/fr/workflows-step-code.webp)

## Erreurs

| Erreur                | Quand                                                            |
| --------------------- | ---------------------------------------------------------------- |
| `WorkflowError`       | Vous la levez pour refuser une demande : un statut et un message |
| `StepFailedError`     | Une étape a échoué après ses essais                              |
| `StepLimitReached`    | L'erreur d'un run arrêté après sa limite d'étapes                |
| `WorkflowUnavailable` | Le workflow ne prend plus de run : coupé dans la console         |
