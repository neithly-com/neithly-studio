# Protéger une route avec la clé

Pour une route que seuls vos programmes appellent.

## 1. Choisir l'accès

Ouvrez le workflow, puis son onglet **Réglages**. Dans **Accès**, vérifiez que **Protégée par la clé** est choisie : c'est le choix par défaut d'une nouvelle route. Si vous l'aviez changé, choisissez-la et commitez.

![Le réglage Accès d'une route](../../images/fr/access-setting.webp)

## 2. L'appeler

Envoyez la clé de l'API dans l'en-tête `x-api-key`. Sans elle, la réponse est 401.

```bash
curl -X POST https://api.example.com/orders -H "x-api-key: $API_KEY"
```

Sur Dev, l'outil fabrique la clé et ne la montre jamais : appelez Dev depuis le mode test, qui l'envoie pour vous. Sur Staging et Production, vous définissez `API_KEY` vous-même, 32 caractères ou plus.

## Ensuite

- [Qui peut appeler une route](../access.md)
