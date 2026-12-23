# Quitter l'outil

Le code est à vous, et tourne sans l'outil.

## 1. Prendre le code

Gardez votre dépôt distant, ou téléchargez le code depuis le menu des branches de l'éditeur : un zip des fichiers, sans l'historique.

## 2. Supprimer le projet dans l'outil

Rien dans vos applications n'appelle l'outil.

## 3. Retirer ce qui ne servait qu'à lui

L'API d'administration, dans `apps/<app>/src/admin`, reste fermée sans `ADMIN_API_KEY`. Vous pouvez la supprimer.

Vos lignes restent dans vos bases. Celles de Dev sont sur le serveur de l'outil : exportez d'abord ce qu'il vous faut.

## Ensuite

- [Travailler sur le code vous-même](../your-code.md)
