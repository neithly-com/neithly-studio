# Réessayer une étape qui échoue

Un service que vous appelez est parfois indisponible un instant. Vous pouvez demander que l'étape soit retentée avant que le run échoue.

Prenons un workflow avec une étape de code qui envoie une facture.

## 1. Ouvrir l'étape

Dans l'organigramme, sélectionnez l'étape. Dans le tiroir, ouvrez **Échecs et nouveaux essais**.

## 2. Choisir combien de fois

Réglez **Essais** sur `3` et **Délai entre les essais** sur `2s`. L'étape attend 2 secondes, puis 4 : le délai double à chaque fois.

## 3. Choisir la suite

Sous **Si l'étape échoue encore** :

- **Arrêter le run** : le run échoue, sauf si un **Essayer** autour de l'étape rattrape l'erreur.
- **Continuer avec une valeur** : le workflow continue avec la valeur que vous donnez, comme `null`.

## Ne pas envoyer deux fois

Une étape peut se rejouer après avoir fait son travail, si l'application s'arrête au mauvais moment. Donnez au service la clé de l'étape, `stepInfo().idempotencyKey` : elle reste la même à chaque essai, le service reconnaît donc la même facture.

## Ensuite

- [Les workflows](../workflows.md)
- [Runs et monitoring](../runs.md)
