# Projets

Un projet, c'est un dépôt git. L'outil en garde sa propre copie, avec ou sans remote.

## Applications

Chaque dossier de `apps/` est une application.

| Genre        | Ce qu'il fait tourner                          |
| ------------ | ---------------------------------------------- |
| **API**      | NestJS avec le moteur de workflows, ou FastAPI |
| **Site web** | Un site construit avec Vite                    |

### Ajouter une application

1. Sur la page du projet, ajoutez une API, ou choisissez **Nouvelle application** sous les applications de la barre latérale.
2. Choisissez son modèle : **NestJS** (workflows, événements et tables), ou un modèle qu'apporte une [extension](extensions.md), comme **FastAPI** en Python.
3. Commitez-la dans l'éditeur : elle entre d'abord dans vos changements, et existe une fois commitée.

> Une application FastAPI a sa santé, son API d'administration et ses journaux, et lit les tables du projet par SQLAlchemy. Les workflows et les événements restent dans les API NestJS.

Une API commitée sur la branche de Dev y tourne aussitôt, avant toute fusion. Supprimée sur cette branche, elle s'y arrête, et reste dans le projet tant que la branche par défaut la contient. Dev ne lance pas encore de site web : l'outil le liste sur la page du projet, et en Staging et Production il vérifie l'adresse que tu donnes.

L'outil trouve aussi les applications que vous ajoutez vous-même au dépôt, sur la branche par défaut et sur celle de Dev. Quand il ne reconnaît pas un dossier, les réglages du projet disent pourquoi.

### Lire la page du projet

La page du projet montre chaque application dans chaque environnement.

![La page du projet : chaque application dans chaque environnement](../images/fr/projects-overview.webp)

| Partie                        | Ce qu'elle montre                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| En-tête d'un environnement    | Son nom (un lien vers son tableau de bord), son état, la branche qu'il suit, un cadenas s'il est protégé |
| Une API dans un environnement | Le commit qui tourne, relié à l'hébergeur du dépôt distant, et la date de ce commit                      |

### Modifier une application

La roue dentée de l'application, sur la page du projet, ouvre son onglet **Réglages**, où vous changez son nom et son groupe. Son dossier et son type sont lus dans le code.

### Retirer une application

1. Dans son onglet **Réglages**, sous **Zone de danger**, choisissez **Retirer…**. La suppression de son dossier entre dans les changements de la branche de Dev.
2. Commitez-la dans l'éditeur, puis fusionnez-la dans la branche par défaut.
3. Au même endroit, choisissez **Supprimer…** : l'outil oublie ses adresses et ses clés.

## La page des projets

L'accueil liste les projets en **Cartes** ou en **Liste** ; le choix est gardé dans ce navigateur. Les cartes montrent trois environnements au plus (sans Local, puis **+N**).

![La liste des projets](../images/fr/projects-list.webp)

Le **menu des projets** de la barre latérale liste les cinq derniers projets ouverts, et ouvre chacun sur l'environnement que vous avez utilisé en dernier. Quand un projet a plus d'applications que la barre latérale n'en montre, un nombre apparaît près de **Applications** et la liste s'estompe en bas jusqu'à ce que vous en atteigniez la fin.

## Étiquettes et groupes

Dans les réglages d'un projet, **Général** contient ce que montre sa carte : une description, des étiquettes et un groupe.

Ajoutez une étiquette avec Entrée ou une virgule, retirez-en une avec Retour arrière dans le champ vide ; celles des autres projets sont proposées pendant la saisie.

## Les réglages

Ce qui supprime ou abandonne demande d'abord, et dit ce qui est perdu et ce qui reste, en lignes courtes ou en groupes à ouvrir quand il y a beaucoup à lire.

Deux projets ne prennent jamais le même nom, majuscules ou non : le champ le dit, et rien n'est
enregistré tant qu'un autre nom n'est pas saisi.

## Bannière et icône

La page d'un projet peut porter une bannière : une bande en haut, qui est une image ou une couleur de
la palette. Réglez-la dans les **Réglages du projet**, carte **Apparence** : **Choisir une image**
(PNG, JPEG, WebP ou GIF ; au-delà de 2 Mo elle est réduite, sauf une image animée), ou une couleur en dessous ; **Retirer l'image** l'enlève.
L'icône d'un projet peut aussi être une image (carrée ; au-delà de 256 Ko elle est réduite, sauf une image animée) : elle prend la place de
l'icône du jeu sur la carte, la page et la barre latérale. Les fichiers SVG ne sont pas pris.
