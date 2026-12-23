# Attendre un événement

Un workflow peut s'arrêter jusqu'à ce que quelque chose arrive, comme un paiement, sans occuper de processus.

## 1. Ajouter l'attente

Dans l'organigramme, choisissez **Ajouter un nœud**, puis **Attendre**. Dans le tiroir, choisissez l'événement et la durée maximale d'attente.

## 2. Prévoir le silence

Quand le délai est passé, l'attente donne `null`. Ajoutez un **Si** après elle pour décider quoi faire alors.

## 3. L'essayer

Dans le mode test, lancez le workflow, puis émettez l'événement. Le run continue. Vous pouvez aussi avancer le temps pour voir le délai expirer.

Un workflow qui attend ne peut pas répondre à une requête : déclenchez-le par un événement, ou lancez-le depuis un autre workflow.

## Ensuite

- [Événements et flux](../events-and-flow.md)
