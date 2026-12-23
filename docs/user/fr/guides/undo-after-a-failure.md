# Annuler après un échec

Un paiement est passé, puis la réservation a échoué : il faut rembourser.

## 1. Écrire les deux étapes

Dans la vue **Code**, donnez à l'étape le nom de la méthode qui l'annule. Ici `bank` désigne le client de votre service de paiement :

```ts
@Step({ undo: "refund" })
async charge(amount: number) {
  return bank.charge(amount, stepInfo().idempotencyKey);
}

@Step({ attempts: 5 })
async refund(charge: Charge) {
  return bank.refund(charge.id, stepInfo().idempotencyKey);
}
```

## 2. Laisser faire

Quand une étape suivante échoue, le run annule ses étapes terminées, de la dernière à la première.

## À savoir

- Une annulation peut tourner plusieurs fois : donnez au service la clé de l'étape.
- Annuler un run ne défait rien.

## Ensuite

- [Les workflows](../workflows.md)
