# Les fonctions

Une fonction est un ensemble d'étapes que plusieurs workflows partagent. Vous la créez et l'appelez depuis l'éditeur, pas seulement dans le code.

## Créer une fonction

Dans l'explorateur, ouvrez le menu d'un dossier d'une API et choisissez **Nouvelle fonction…**. Donnez-lui un nom, comme `send-invoice`.

![Le menu du dossier orders dans l'explorateur, avec Nouvelle fonction… encadré](../images/fr/functions-create.webp)

L'outil écrit `functions/send-invoice.function.ts`, avec une première étape nommée `run`, et la déclare dans le module le plus proche. Ce sont des brouillons jusqu'au commit.

```ts
import { Step, WorkflowFunction } from "@repo/workflow";

@WorkflowFunction({ slug: "send-invoice" })
export class SendInvoice {
  @Step()
  async run() {}
}
```

![Le fichier de la fonction send-invoice : son décorateur et son étape sont encadrés](../images/fr/functions-code.webp)

## L'appeler depuis un workflow

Dans l'organigramme, choisissez **Ajouter un nœud**. Sous **Fonctions du projet**, chaque étape de chaque fonction est listée, comme `send-invoice.run`. Choisissez-en une, puis donnez ses entrées dans le tiroir.

**Nouvelle fonction…**, dans le même menu, crée la fonction et l'appelle aussitôt.

![Le choix du nœud : sous Fonctions du projet, send-invoice.run est encadré](../images/fr/functions-call.webp)

## Lire et modifier une fonction

| Vue                        | Ce que vous pouvez faire                                                       |
| -------------------------- | ------------------------------------------------------------------------------ |
| **Organigramme**, **Pile** | Lire chaque méthode, choisie par son nom au-dessus du schéma. En lecture seule |
| **Code**                   | Modifier la fonction, ajouter des étapes et des entrées                        |

## À savoir

| Sujet             | Règle                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------- |
| Dans le workflow  | Un appel est une étape du workflow, enregistrée sous `send-invoice.run`                     |
| Nouveaux essais   | Les réglages de l'étape sont dans le fichier de la fonction, pas dans le tiroir du workflow |
| D'où l'appeler    | Un module du workflow doit fournir la fonction                                              |
| Nom               | Deux fonctions ne peuvent pas avoir le même nom                                             |
| Forme du workflow | Une fonction s'appelle depuis un workflow écrit en classe, pas avec `defineWorkflow`        |
