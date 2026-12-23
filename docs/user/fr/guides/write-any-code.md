# Écrire ce qu'on veut dans un workflow

Un workflow est une classe TypeScript. Ce que le schéma ne propose pas, vous l'écrivez.

## 1. Ouvrir le code

Ouvrez le workflow et choisissez la vue **Code**.

## 2. Écrire une étape

Mettez tout ce qui a un effet dans une méthode marquée `@Step()` : une bibliothèque, une boucle, une requête.

```ts
@Step()
async total(prices: number[]) {
  return prices.reduce((sum, price) => sum + price, 0);
}
```

## 3. Revenir au schéma

Les trois vues montrent le même fichier. Ce que le schéma ne reconnaît pas reste une ligne **Code**.

Hors d'une étape, le code rejoue quand un run reprend : gardez l'heure, les tirages et les appels dans des étapes.

## Ensuite

- [La vue Code](../code-view.md)
