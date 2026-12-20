# Travailler avec un assistant IA

L'outil a un serveur MCP, `nocode-mcp`, qui laisse un assistant IA (Claude, l'agent de votre éditeur)
lire vos projets : leurs applications, workflows, routes, runs et journaux. Il lit seulement, avec
les droits du compte que vous lui donnez. Il n'écrit rien.

## Ce que l'assistant peut lire

| Outil               | Ce qu'il donne                                                          |
| ------------------- | ----------------------------------------------------------------------- |
| `list_projects`     | Les projets, avec leurs applications et leurs environnements            |
| `list_applications` | Les applications d'un projet                                            |
| `list_workflows`    | Les workflows d'un environnement, et combien de runs sont actifs        |
| `list_routes`       | Les routes qu'une API d'un environnement sert                           |
| `list_runs`         | Les runs d'un environnement, par workflow ou statut, une page à la fois |
| `get_run`           | Un run, avec ses étapes et son erreur                                   |
| `read_logs`         | Les dernières lignes d'une API, par niveau, mots ou run                 |

## Le mettre en place

1. Dans le dépôt de l'outil, construisez le serveur : `pnpm --filter @repo/mcp build`.
2. Dans **Préférences > Clés d'API**, faites une clé : donnez-lui un nom, cochez **Lecture seule**
   si l'assistant ne doit que lire, et copiez son texte : il n'est montré qu'une fois, l'outil n'en
   garde aucune copie.
3. Dites à votre assistant de le lancer. Pour Claude Code :

```bash
claude mcp add nocode \
  --env NOCODE_URL=http://localhost:3000 \
  --env NOCODE_API_KEY=nck_… \
  -- node /chemin/du/depot/packages/mcp/dist/nocode-mcp.js
```

`NOCODE_URL` est l'adresse de l'API de l'outil. La clé a les droits de votre compte, ou ceux d'un
Lecteur si elle est en lecture seule ; elle ne gère jamais les personnes ni les autres clés.
Révoquez-la dans le même menu quand vous ne l'utilisez plus : elle cesse de marcher aussitôt. Le
menu montre quand chaque clé a servi pour la dernière fois.

Gardez la clé hors des fichiers que vous commitez.
