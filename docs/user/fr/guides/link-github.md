# Relier un projet à GitHub

L'outil garde le code de son côté. Un dépôt distant vous en donne une copie et les pull requests.

## 1. Préparer GitHub

Créez un dépôt **vide**, et un jeton à droits fins avec **Contents** en lecture et écriture. Ajoutez **Workflows** si vous voulez une CI.

## 2. Le relier

Dans **Réglages du projet › Dépôt**, indiquez l'adresse `https` du dépôt, puis **Indiquer le jeton**. Le jeton est chiffré et n'est plus jamais affiché.

Pour ajouter le fichier de CI de GitHub, cochez **Ajouter une CI (GitHub Actions)**.

## 3. Vérifier

**Connexion** dit si le dépôt répond. Un jeton qui lit mais ne peut pas pousser passe ce contrôle : le premier envoi le dira.

GitLab fonctionne pareil. Sa CI n'a pas encore été essayée sur un vrai GitLab.

## Ensuite

- [Branches et dépôt](../branches.md)
