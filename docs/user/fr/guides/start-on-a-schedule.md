# Lancer un workflow à heure fixe

Ici : un rapport chaque matin.

## 1. Choisir l'horaire

Créez un workflow, ou ouvrez son onglet **Réglages**, et sous **Lancé par** choisissez **Planifié**. Donnez l'heure avec ses champs, et le fuseau horaire.

## 2. Commiter

L'horaire vaut une fois le commit déployé. Le workflow ne reçoit aucune entrée.

## À savoir

- Si rien ne tournait à l'heure prévue, un seul run part au retour de l'application, pas un par heure manquée.
- Un nouveau run part même si le précédent n'est pas fini.

## Ensuite

- [Les workflows](../workflows.md)
