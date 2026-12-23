# Votre premier projet

Créer un projet, ajouter un workflow et le lancer. L'outil doit être [installé](installation.md).

## 1. Créer le projet

Seul un administrateur crée un projet ; les autres voient ceux qu'un administrateur leur donne.

1. À l'accueil, choisissez **Nouveau projet** et donnez-lui un nom qu'aucun autre projet n'a.
2. Gardez **Partir de zéro** : l'outil écrit un dépôt de départ sur son serveur. Vous pourrez le relier à GitHub ou à un autre hébergeur maintenant ou plus tard.
3. Choisissez **Créer le projet**.

Le projet démarre vide : aucune application, aucune base. Son accueil propose **Nouvelle application**, qui apporte ce qu'il faut à une API ; la base et les workflows viennent avec la première table ou le premier workflow. La fenêtre dit ce qu'elle ajoute ; ces fichiers sont des brouillons, commités avec les vôtres.

| Vous avez                | Ce que c'est                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `main`, `dev`, `staging` | Trois branches. Vous travaillez sur `dev` ; `staging` sert à l'environnement de ce nom |
| Local                    | Un environnement sur votre machine, qui suit `dev`                                     |
| Dev                      | Un environnement que l'outil fait tourner, qui suit `dev`                              |

## 2. Ajouter un workflow

Un workflow tourne dans une API. Dans un projet qui n'en a pas encore, **Nouveau workflow** depuis la racine demande aussi le nom et le dossier de l'API, et crée les deux.

1. Dans l'explorateur, clic droit sur `apps/api/src` puis **Nouveau workflow**.
2. Nommez-le, choisissez **Requête HTTP**, la méthode `POST` et un chemin comme `/hello`. **Accès** dit qui peut l'appeler : la clé de l'API (par défaut), un [utilisateur connecté](access.md) ou tout le monde.
3. Choisissez **Créer** : le workflow s'ouvre en organigramme.
4. Ajoutez un nœud avec un **+** : une étape de code, une condition, une pause, un appel HTTP… Sélectionnez un nœud pour le modifier.

**Pile** et **Code** montrent le même fichier.

## 3. Commiter

Jusqu'ici, tout est en brouillon. Ouvrez **Changements**, lisez les différences, écrivez un message et commitez. L'outil vérifie les types, le lint et la construction, écrit une migration si vous avez changé une table, puis déploie Dev.

## 4. Le lancer

Choisissez **Ouvrir le mode test** en haut de l'éditeur : il agit sur l'environnement affiché dans la barre latérale, ici Dev. Prenez votre workflow, remplissez la requête et envoyez-la : la réponse s'affiche sous la requête.

| Dans le mode test      | Ce que cela fait                                                    |
| ---------------------- | ------------------------------------------------------------------- |
| **Ajouter un en-tête** | Envoie vos propres en-têtes avec une route                          |
| Le commit de Dev       | Dit quel commit tourne, ou qu'il se déploie                         |
| **Redéployer**         | Proposé quand la branche a dépassé ce commit                        |
| Un run                 | Montre ce qu'il a reçu, et ce qu'il a rendu ou pourquoi il a échoué |

Un workflow qui répond dans la requête ne laisse pas de run. Pour en voir un, créez un workflow lancé par un **événement** et émettez l'événement depuis le mode test : le run s'affiche étape par étape, et vous pouvez avancer le temps au lieu d'attendre une pause.

## Ensuite

- [L'éditeur](editor.md)
- [Workflows](workflows.md)
- [Le mettre en production](environments.md#staging-and-production)
