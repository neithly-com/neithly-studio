# Protéger une route avec la clé

Pour une route que seuls vos programmes appellent.

## 1. Choisir l'accès

Ouvrez le workflow, puis son onglet **Réglages**. Dans **Accès**, choisissez **Protégée par la clé**, et commitez.

## 2. L'appeler

Envoyez la clé de l'API dans l'en-tête `x-api-key`. Sans elle, la réponse est 401.

```bash
curl -X POST https://api.example.com/orders -H "x-api-key: $API_KEY"
```

Sur Dev, le mode test envoie la clé pour vous. Sur Staging et Production, vous définissez `API_KEY` vous-même, 32 caractères ou plus.

## Ensuite

- [Qui peut appeler une route](../access.md)
