# Relier un assistant IA

Un assistant peut lire vos projets, et les modifier si vous l'autorisez.

## 1. Construire le serveur

Le serveur se construit depuis le code de l'outil, que l'image Docker ne donne pas. Il vous faut Node et pnpm :

```bash
git clone https://github.com/neithly-com/neithly-studio.git
cd neithly-studio
pnpm install
pnpm --filter @repo/mcp build
```

## 2. Faire une clé

Dans **Compte > Clés d'API**, tapez un **Nom de la clé**, choisissez **Lecture seule** pour commencer, puis **Faire une clé d'API**. Copiez-la : elle n'est affichée qu'une fois.

![Le formulaire qui fait une clé d'API en lecture seule](../../images/fr/connect-an-ai-assistant-key.webp)

## 3. La déclarer à l'assistant

Pour Claude Code :

```bash
claude mcp add neithly-studio \
  --env NEITHLY_STUDIO_URL=http://localhost:3000 \
  --env NEITHLY_STUDIO_API_KEY=nsk_… \
  -- node /chemin/du/depot/packages/mcp/dist/neithly-studio-mcp.js
```

Pour le laisser agir, prenez une clé en **Lecture et écriture** et ajoutez `NEITHLY_STUDIO_ALLOW_WRITES=true`. Il peut alors changer des environnements en marche : ne le donnez qu'à un assistant de confiance.

## Ensuite

- [Travailler avec un assistant IA](../ai-assistants.md)
