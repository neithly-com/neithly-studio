# Créer une fonction et l'appeler

Une fonction contient des étapes que plusieurs workflows partagent. Ici : envoyer une facture.

## 1. La créer

Dans l'explorateur, faites un clic droit sur un dossier de l'API et choisissez **Nouvelle fonction…**. Nommez-la `send-invoice`.

## 2. Écrire son étape

Le fichier s'ouvre dans la dernière vue utilisée : choisissez **Code** en haut, et remplissez la méthode `run`. Ses paramètres sont ce qu'un workflow lui donnera.

## 3. L'appeler

Dans l'organigramme d'un workflow, choisissez **Ajouter un nœud**, puis `send-invoice.run` sous **Fonctions du projet**. Le nœud porte le nom de la méthode, `run`, avec `send-invoice` dessous. Donnez ses entrées dans le tiroir : d'ici là, le nœud est en erreur.

## Ensuite

- [Les fonctions](../functions.md)
