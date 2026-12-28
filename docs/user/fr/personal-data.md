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
| Sauvegardes du bouton de mise à jour : `/data`, sans les paquets des projets                | Les trois dernières     | Un compte supprimé y reste jusqu'à leur remplacement        |

Deux cookies, que l'outil utilise pour fonctionner : le cookie de session, et un cookie qui dit à l'outil que ce navigateur s'est déjà connecté à un compte (un an, un par compte ; il contient une empreinte, pas un mot de passe), pour que quelqu'un qui échoue à se connecter à votre place ne puisse pas vous empêcher d'entrer.

## Ce que gardent les applications

| Donnée                                          | Durée                                               | À savoir                                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Vos tables                                      | Jusqu'à ce que votre application, ou vous, l'efface |                                                                                                                                         |
| Runs et événements                              | 90 jours après la fin du run                        | `RUN_RETENTION_DAYS`, une variable de chaque API, change la durée ; `0` garde tout                                                      |
| Problèmes des appels de routes                  | La même durée                                       | Ils gardent le statut et le message de l'erreur, qui peut citer ce que l'appelant a envoyé                                              |
| Clés d'idempotence                              | 24 heures                                           | La réponse de l'appel, pour la rendre à nouveau. Une clé dont le run a été supprimé peut en lancer un nouveau                           |
| Comptes des extensions de connexion             | Tant que leurs lignes existent                      | Supprimez-en un depuis la [page de la base de données](tables.md)                                                                       |
| Rôles et groupes donnés par des extensions      | Tant que la ligne de la personne existe             | Supprimés avec sa ligne dans la table des personnes                                                                                     |
| Personnes qui se sont connectées (`auth_users`) | Tant que leur ligne existe                          | Supprimez-la depuis la [page de la base de données](tables.md), en plus du compte, sinon elle [revient](access.md) à son prochain appel |
| Journaux                                        | Selon les réglages de l'hébergement                 |                                                                                                                                         |

Un run qui n'est pas fini n'est jamais supprimé, ni un événement émis depuis le début du plus ancien d'entre eux, ou depuis un run en échec encore gardé (qui peut être relancé). Les applications qui partagent une base doivent régler la même durée : la plus courte l'emporte. Les statistiques de la console ne remontent pas plus loin.

## Où vont les données

L'outil appelle GitHub (pour voir si une nouvelle version est sortie, ce que `UPDATE_CHECK=off`
arrête, pour lire les extensions, les images de profil, et la connexion avec GitHub si vous la
configurez), votre dépôt distant, vos environnements, et les registres d'où viennent vos paquets et
vos langages.

Sur votre ordinateur, le Turborepo qui lance les tâches d'un projet généré envoie des mesures d'usage
anonymes à Vercel. `TURBO_TELEMETRY_DISABLED=1` les coupe.

Un assistant branché [par MCP](ai-assistants.md) peut lire des lignes, des runs et des journaux : ce
qu'il lit part chez le fournisseur de cet assistant.
