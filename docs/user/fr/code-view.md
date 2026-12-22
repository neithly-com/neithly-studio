# Vue Code

Écrivez directement en TypeScript, avec les outils de votre projet.

## Complétion et erreurs

La complétion, les erreurs, **Aller à la définition**, **Trouver les références**, **Renommer le symbole** et **Formater le fichier** marchent une fois les paquets de la branche installés, ce que l'outil fait de lui-même. Le panneau **Problèmes** rassemble ce qui ne va pas.

Le linter du projet (oxlint) marque ses remarques environ une seconde après la dernière frappe. Survolez-en une pour la lire et appliquer sa correction.

## Les réglages de l'éditeur

**Réglages du projet** › **Éditeur** vaut dans ce navigateur, pour tous les projets :

- **Formater en enregistrant** (Ctrl S) ;
- **Afficher les erreurs du linter** ;
- **Couper les lignes longues** ;
- la **taille** et les **couleurs** du code.

La même page dit dans quelle vue s'ouvre chaque type de fichier.

## Les fichiers Python

Les fichiers Python d'une application FastAPI sont colorés, et vérifiés par Pyright, que l'extension apporte. Il attend que la branche soit installée, et lit les autres fichiers Python tels que commités.

## Lien vers une ligne

Cliquez sur un numéro de ligne pour sélectionner la ligne et copier son lien ; Maj et un clic sur un autre numéro prend les lignes entre les deux. **Copier le lien vers cette ligne** est aussi dans le menu du clic droit.

## Les routes d'un contrôleur

Un contrôleur dessine une route à la fois. Choisissez-la dans la colonne de gauche ; au-dessus du schéma viennent sa méthode, son chemin et le workflow qu'elle lance.

## Faire d'un dossier un module

Dans le menu d'un dossier, **En faire un module** écrit son module NestJS et l'ajoute au module au-dessus. Ses workflows, fonctions, événements et contrôleurs y passent. Une route qui utilise autre chose que les workflows reste où elle est. Il en va de même quand vous déplacez un fichier vers le dossier d'un autre module : le module de son nouveau dossier le liste, et celui qui le listait ne le liste plus.
