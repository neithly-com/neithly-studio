# Réessayer une étape qui échoue

Un service que vous appelez est parfois indisponible un instant. Vous pouvez demander que l'étape soit retentée avant que le run échoue.

Prenons un workflow qui appelle un service de stock pour réserver les articles d'une commande.

## 1. Ouvrir l'étape

Dans l'organigramme, sélectionnez l'appel. Dans le tiroir, ouvrez **Échecs et nouveaux essais**.

![Le tiroir de l'appel HTTP, ouvert sur Échecs et nouveaux essais](../../images/fr/retry-a-step-open.webp)

## 2. Choisir combien de fois

Réglez **Nouvel essai** sur **3 essais** et **Délai entre les essais** sur `2` secondes. L'étape attend 2 secondes, puis 4 : le délai double à chaque fois. **Nouvel essai** est le réglage d'un appel HTTP ; sur une autre étape, réglez **Essais** et **Délai entre les essais**.

![Nouvel essai réglé sur 3 essais, avec un délai de 2 secondes](../../images/fr/retry-a-step-set.webp)

## 3. Choisir la suite

Sous **Si l'étape échoue encore** :

- **Arrêter le run** : le run échoue, sauf si un **Essayer** autour de l'étape rattrape l'erreur.
- **Continuer avec une valeur** : le workflow continue avec la valeur que vous donnez, comme `null`.

## Ne pas le faire deux fois

Une étape peut se rejouer après avoir fait son travail, si l'application s'arrête au mauvais moment. Donnez au service la clé de l'étape, `stepInfo().idempotencyKey` : elle reste la même à chaque essai, le service reconnaît donc la même réservation.

## Ensuite

- [Les workflows](../workflows.md)
- [Runs et monitoring](../runs.md)
