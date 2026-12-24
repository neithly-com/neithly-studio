# Connecter des utilisateurs avec Basic Auth

Pour une route que seule une personne connectée appelle. Un admin installe le module une fois.

## 1. Installer le module

Ouvrez **Extensions**, puis **Découvrir**, ouvrez Basic Auth et choisissez **Installer**.

## 2. L'ajouter au projet

Le projet ouvert, ouvrez le module, choisissez **Ajouter aux applications de** votre projet, puis la branche et les applications. Relisez la nouvelle branche et fusionnez-la.

![La fenêtre qui ajoute Basic Auth à un projet](../../images/fr/extensions-add-module.webp)

## 3. Protéger une route

Dans l'onglet **Réglages** d'un workflow, mettez **Accès** sur **Utilisateur connecté**, et commitez.

Les étapes proposent alors `currentUser.id`, `currentUser.name` et `currentUser.role`.

## Ensuite

- [Qui peut appeler une route](../access.md)
