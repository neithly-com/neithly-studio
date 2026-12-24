# Branches et dépôt

Un projet est un dépôt git. L'outil en garde sa propre copie, avec ou sans dépôt distant.

## Avec ou sans remote

Sans remote, le code ne vit que dans l'outil : [sauvegardez son volume](updates.md#sauvegarder), ou téléchargez le code depuis **Réglages du projet › Dépôt** (la branche de Dev, en zip).

Pour relier un remote, créez un dépôt vide chez votre hébergeur et un jeton qui peut lire et pousser. Donnez les deux dans les réglages. L'adresse est en `https`, sans identifiants. Le jeton est chiffré et n'est plus jamais montré ; **Remplacer le jeton** en donne un autre.

| Ce que vous utilisez             | Le jeton a besoin de                                                      |
| -------------------------------- | ------------------------------------------------------------------------- |
| GitHub, jeton à granularité fine | **Contents** en lecture et écriture                                       |
| Un fichier GitHub Actions        | **Workflows** aussi : sans ce droit, GitHub refuse de recevoir ce fichier |

Un nouveau projet n'a pas de CI. Avec une adresse GitHub ou GitLab, **Ajouter une CI** ajoute le fichier que l'hébergeur lance à chaque push sur main et à chaque pull ou merge request. Celle de GitLab a besoin d'un runner capable de lancer Docker. Le fichier GitLab n'a pas encore été essayé sur un vrai GitLab.

| Dans les réglages   | Ce que cela fait                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Connexion**       | Dit si le dépôt répond avec le jeton. Ne vérifie que la lecture : c'est le premier push qui renseigne sur l'écriture |
| **Délier le dépôt** | Oublie l'adresse et le jeton. L'outil garde le code et toutes les branches, et ne modifie rien chez l'hébergeur      |

Vous pouvez aussi partir d'un dépôt existant, fait par l'outil ou écrit à la main selon ses [conventions](your-code.md#conventions).

En haut de chaque page d'un projet, des badges disent si le serveur d'exécution répond et si un remote est relié.

## Branches

| Branche   | Suivie par   | D'où viennent ses changements |
| --------- | ------------ | ----------------------------- |
| `dev`     | Local et Dev | Vos commits                   |
| `staging` | Staging      | Une fusion de `dev`           |
| `main`    | Production   | Une fusion de `staging`       |

![Le menu des branches](../images/fr/branches-menu.webp)

C'est le réglage par défaut. Les branches se créent et se suppriment dans l'éditeur, depuis son menu des branches, pas dans les réglages. Changez la branche d'un environnement dans ses **Réglages de l'environnement**. La branche d'un environnement **protégé** est en lecture seule dans l'éditeur.

Avec un dépôt distant sur GitHub ou GitLab, **Réglages du projet › Dépôt** dit aussi si l'hébergeur protège la branche de chaque environnement. L'outil ne fait que le lire, avec le jeton du dépôt, et n'y change jamais une règle. Une branche que l'outil protège et que l'hébergeur laisse ouverte est signalée, puisque c'est chez l'hébergeur qu'un push est refusé. Un jeton qui ne peut pas lire les protections affiche « Hébergeur : non lu », avec la raison.

## Commits poussés ailleurs

Quand un remote est relié, l'outil le vérifie (au plus une fois par minute) et affiche un badge « N sur le distant » à droite du sélecteur de branche lorsque le remote a des commits que la branche n'a pas, par exemple après un push depuis votre ordinateur. Appuyez dessus pour les récupérer. Le badge n'apparaît qu'aux personnes qui peuvent écrire, et rien ne bouge avant votre appui. Quand le remote est injoignable, aucun badge n'est affiché.

Si quelqu'un réécrit l'historique d'une branche chez l'hébergeur (un reset suivi d'un force-push), un fetch rend la branche de l'outil identique à celle du remote. Les commits que l'outil avait sur cette branche et que le remote n'a plus ne sont pas supprimés : l'outil les garde, hors de la liste des branches, pour pouvoir les retrouver.

Avant cela, le badge à droite du sélecteur de branche devient rouge et dit **Historique réécrit** : il ouvre le choix de récupérer en gardant les commits, ou d'attendre. Après la récupération, une notice dit combien de commits sont gardés, et **Remettre en branche** en fait une branche nommée `recovered/<branche>-<sha>`, poussée comme toute branche. Les mêmes badges (**N sur le distant**, **Historique réécrit**) apparaissent dans l'en-tête des autres pages du projet, et **Distant injoignable** apparaît sur toutes les pages quand le remote ne répond pas : vos brouillons sont gardés, et vous pourrez recommiter quand il répondra.

## Fusionner des branches

Une branche se fusionne dans une autre depuis l'éditeur : voir [Fusionner des branches](commit.md#fusionner-des-branches). L'outil n'a pas de demandes de fusion ; pour une relecture, ouvrez une pull request chez votre hébergeur (GitHub, GitLab…).

Avant de fusionner, l'outil dit :

- ce que la fusion fait aux lignes déjà là ;
- chaque application qu'elle retire de la cible (sans son `package.json`, l'outil ne la construit ni ne la déploie plus).

Elle attend pendant que l'outil écrit la migration du dernier commit. Quand cette migration ne peut pas être écrite (une colonne a-t-elle été renommée ?), la fusion vers la branche d'un environnement protégé est refusée ; vers une autre branche elle reste possible, et la question y suit le code.

> Une fusion ne déploie rien par elle-même : votre hébergement le fait, puisqu'il suit la branche.

## Mettre à jour le code de l'outil

Un projet a sa propre copie du moteur de workflows et de l'API d'administration. Quand l'outil en apporte une nouvelle version, **Réglages du projet** › **Mise à jour** la propose, comme une branche à relire et fusionner qui garde vos changements.

L'onglet compare la branche que Dev fait tourner (choisissez-en une autre en haut). Avant de créer la branche, il liste ce que la mise à jour touche par genre de fichier (moteur de workflows, API d'administration, migrations, configuration, autres) et ce que veut dire prendre ou non chaque genre. Il signale un risque plus élevé, dans un bloc orange, quand vous et l'outil avez changé les mêmes fichiers, ou quand une migration l'accompagne. Les fichiers à régler sont des cartes à part.
