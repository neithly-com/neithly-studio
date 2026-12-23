# Créer son premier projet

En quelques minutes : un projet, une route qui répond, et Dev qui la fait tourner. Seul un admin crée un projet.

## 1. Créer le projet

Sur l'accueil, choisissez **Nouveau projet** (**Créer un projet** tant qu'il n'y en a aucun), donnez-lui un nom, gardez **Partir de zéro**, puis **Créer le projet**.

## 2. Ajouter un workflow

Choisissez **Nouveau workflow**. Donnez un nom. Dans un projet sans API, la fenêtre demande aussi **Nom de l'API** et **Dossier de l'API** : gardez ceux proposés. Choisissez **Requête HTTP** avec la méthode `POST` et le chemin `/hello`, puis **Créer**. Il s'ouvre en organigramme ; **Organigramme**, **Pile** et **Code** changent la vue, et l'éditeur garde la dernière choisie.

![La fenêtre qui crée un workflow](../../images/fr/first-project-new-workflow.webp)

## 3. Commiter

Ouvrez **Changements**, écrivez un message et commitez. Le premier commit contient toute l'API écrite par l'outil : beaucoup de fichiers, c'est normal. L'outil vérifie le code, puis déploie Dev, ce qui prend environ une minute.

## 4. L'essayer

Choisissez **Ouvrir le mode test** : il agit sur l'environnement affiché dans la barre latérale, ici Dev. Prenez votre workflow et envoyez la requête : la réponse s'affiche dessous.

![Le mode test : la requête, puis sa réponse](../../images/fr/first-project-test-mode.webp)

## Ensuite

- [Protéger une route avec la clé](protect-with-the-key.md)
- [Votre premier projet, en détail](../first-project.md)
