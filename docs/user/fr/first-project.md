# Votre premier projet

Cette page crée un projet, lui ajoute un workflow et le lance. L'outil doit être
[installé](installation.md).

## 1. Créer le projet

Seul un administrateur crée un projet ; les autres voient ceux qu'un administrateur leur donne.

1. Sur la page d'accueil, choisissez **Nouveau projet**, à droite de la recherche (ou la dernière
   carte, **Créer un projet**), et donnez-lui un nom qu'aucun autre projet ne porte.
2. Gardez **Partir de zéro**. L'outil écrit un dépôt de départ sur son propre serveur. Vous pouvez le
   relier à GitHub ou à un autre hébergeur maintenant, ou plus tard dans les réglages du projet.
3. Choisissez **Créer le projet**.

Le projet démarre avec son socle seul : ni application, ni base de données. Le premier démarrage lit
le projet, et l'éditeur s'ouvre quand c'est fait. Son accueil propose **Nouvelle application**, qui
apporte ce dont une API a besoin ; la base de données et les workflows arrivent avec la première
table ou le premier workflow.
La fenêtre qui les crée dit ce qu'elle ajoute aussi ; ces fichiers sont des brouillons, commités avec les vôtres.

Vous avez maintenant une branche `main`, une branche `dev` où vous travaillez, une branche `staging` pour l'environnement du même nom, et deux
environnements qui suivent `dev` : Local, sur votre machine, et Dev, que l'outil fait tourner.

## 2. Ajouter un workflow

Un workflow s'exécute dans une API. Dans un projet qui n'en a pas encore, choisissez **Nouveau
workflow** depuis la racine : la fenêtre demande aussi le nom et le dossier de l'API, et crée les
deux, la route derrière la clé.

1. Dans l'explorateur, allez dans `apps/api/src`, faites un clic droit sur le dossier et choisissez
   **Nouveau workflow**.
2. Nommez-le, choisissez **Requête HTTP** comme déclencheur, avec la méthode `POST` et un chemin comme
   `/hello`. Dans un projet qui a la clé de l'API, **Accès** dit qui peut l'appeler : la clé (par
   défaut), un [utilisateur connecté](access.md) ou tout le monde ; l'onglet **Réglages** du workflow la change ensuite.
3. Choisissez **Créer**. Le workflow s'ouvre en organigramme.
4. Utilisez un **+** de l'organigramme pour ajouter un nœud : une étape de code, une condition, un
   sommeil, un appel HTTP… Sélectionnez un nœud pour le changer dans le tiroir.

Passez à **Pile** ou à **Code** quand vous voulez : les trois montrent le même fichier.

## 3. Commiter

Tout ce qui précède est un brouillon. Ouvrez **Changements**, lisez les différences, écrivez un
message et commitez. L'outil vérifie les types, le lint et le build, écrit une migration si vous avez
changé une table, puis redéploie Dev.

## 4. Le lancer

Choisissez **Ouvrir le mode test** en haut de l'éditeur, puis Dev. Choisissez votre workflow,
remplissez la requête et envoyez-la. La réponse s'affiche sous la requête. Pour une route,
**Ajouter un en-tête** envoie vos propres en-têtes. Le mode test dit quel commit tourne sur Dev, ou
que Dev se déploie ; quand sa branche a avancé au-delà de ce commit, il le signale, avec **Redéployer**. Un run ouvert montre ce qu'il a reçu, et ce qu'il a rendu ou pourquoi il a échoué.

Un workflow qui répond dans la requête ne laisse pas de run. Pour voir un run durable, créez un
workflow lancé par un **événement**, puis émettez cet événement depuis le mode test (le bord gauche du panneau de droite se tire pour l'élargir, la largeur est gardée) : le run
s'affiche étape par étape, et vous pouvez avancer le temps au lieu d'attendre un sommeil. Les runs, les
événements et les journaux partagent un même bloc en bas : tirez son bord haut pour l'agrandir.

## Ensuite

- [L'éditeur](editor.md)
- [Workflows](workflows.md)
- [Le mettre en production](environments.md#staging-and-production)
