# Données personnelles

Ce que l'outil et les applications qu'il génère gardent sur des personnes, combien de temps, et
comment l'effacer. Celui qui installe l'outil, ou déploie une application, est responsable de ces
données, notamment au titre du RGPD. L'auteur de l'outil n'en reçoit aucune.

## Ce que garde l'outil

| Donnée                                                                                      | Durée                   | Comment elle disparaît                                      |
| ------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------- |
| Comptes : e-mail, nom, mot de passe (haché), image, compte GitHub lié, passkeys, clés d'API | Tant que dure le compte | Avec le compte, supprimé par son propriétaire ou un admin   |
| Sessions : le navigateur et sa dernière utilisation                                         | 30 jours                | Les expirées sont supprimées à une connexion suivante       |
| Journal de sécurité : e-mail, action, navigateur                                            | 180 jours               | Il garde jusque-là l'e-mail d'un compte supprimé            |
| Commits : le nom et l'e-mail du compte                                                      | Sans limite             | Ils restent dans git et sur le dépôt distant                |
| Journaux des conteneurs : méthode et chemin ; un message d'erreur peut citer un e-mail      | Selon Docker            | Voir [Installation](installation.md) pour les faire tourner |
| Sauvegardes du bouton de mise à jour : tout `/data`                                         | Les trois dernières     | Un compte supprimé y reste jusqu'à leur remplacement        |

Le cookie de session est le seul, et l'outil en a besoin pour fonctionner.

## Ce que gardent les applications

- **Vos tables** : ce que votre application écrit reste jusqu'à ce qu'elle, ou vous, le supprimiez.
- **Runs et événements** : ce qu'un workflow a reçu et renvoyé est supprimé 90 jours après la fin du
  run. `RUN_RETENTION_DAYS`, une variable de chaque API, change la durée ; `0` garde tout. Un run qui
  n'est pas fini n'est jamais supprimé, ni un événement émis depuis le début du plus ancien d'entre
  eux, ou depuis un run en échec encore gardé, qui peut être relancé. Les applications qui partagent une base doivent dire la même durée : la plus courte
  l'emporte. Les statistiques de la console ne remontent pas plus loin.
- **Problèmes des appels de routes** : la même durée. Ils gardent le statut et le message de l'erreur, qui peut citer ce
  que l'appelant a envoyé.
- **Clés d'idempotence** : la réponse d'un appel qui en envoie une est gardée 24 heures, pour la
  rendre à nouveau. Une clé dont le run a été supprimé peut en lancer un nouveau.
- **Comptes des extensions de connexion** : leurs lignes sont dans vos tables. Supprimez-en un depuis
  la [page de la base de données](tables.md).
- **Journaux** : ce que votre application y écrit, gardé selon les réglages de son hébergement.

## Où vont les données

L'outil appelle GitHub (pour voir si une nouvelle version est sortie, ce que `UPDATE_CHECK=off`
arrête, pour lire les extensions, les images de profil, et la connexion avec GitHub si vous la
configurez), votre dépôt distant, vos environnements, et les registres d'où viennent vos paquets et
vos langages.

Un assistant branché [par MCP](ai-assistants.md) peut lire des lignes, des runs et des journaux : ce
qu'il lit part chez le fournisseur de cet assistant.
