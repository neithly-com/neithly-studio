# Lancer un workflow à heure fixe

Ici : un rapport chaque matin.

## 1. Choisir l'horaire

Créez un workflow, ou ouvrez son onglet **Réglages**, et sous **Lancé par** choisissez **Planifié**. Choisissez la fréquence, avec ses champs (**Personnalisée (cron)** prend une expression cron de cinq champs), et le fuseau horaire (celui de votre navigateur par défaut).

![Un nouveau workflow déclenché par un horaire, avec ses prochains démarrages](../../images/fr/start-on-a-schedule-new-workflow.webp)

## 2. Commiter

L'horaire vaut une fois le commit déployé. Le workflow ne reçoit aucune entrée.

Pour l'essayer sans attendre, ouvrez le mode test, choisissez le workflow puis **Lancer un run**.

## À savoir

- Si rien ne tournait à l'heure prévue, un seul run part au retour de l'application, pas un par heure manquée.
- Un nouveau run part même si le précédent n'est pas fini.

## Ensuite

- [Les workflows](../workflows.md)
