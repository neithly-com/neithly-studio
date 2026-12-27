# Attendre un événement

Un workflow peut s'arrêter jusqu'à ce que quelque chose arrive, comme un paiement, sans occuper de processus.

## 1. Ajouter l'attente

Dans l'organigramme, choisissez **Ajouter un bloc**, puis **Attendre un événement** : la carte ajoutée s'appelle **Attendre**. Dans le tiroir, choisissez l'événement et réglez **Délai** : laissé vide, le workflow attend sans fin.

![Le menu des nœuds sur Attendre un événement, avec le code qu'il écrit](../../images/fr/wait-for-an-event-add.webp)

## 2. Prévoir le silence

Quand le délai est passé, l'attente donne `null`. Ajoutez un **Si** après elle pour décider quoi faire alors.

## 3. L'essayer

Dans le mode test, lancez le workflow, puis émettez l'événement. Le run continue. Pour voir le délai expirer, choisissez **Avancer le temps** sur le run.

Un workflow qui attend ne peut pas répondre à une requête : déclenchez-le par un événement, ou lancez-le depuis un autre workflow.

## Ensuite

- [Événements et flux](../events-and-flow.md)
