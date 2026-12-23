# Environnements

| Environnement  | Où il tourne               | Branche   | Qui le déploie           |
| -------------- | -------------------------- | --------- | ------------------------ |
| **Local**      | Votre machine              | `dev`     | Vous, avec `pnpm dev`    |
| **Dev**        | Le serveur de l'outil      | `dev`     | L'outil, à chaque commit |
| **Staging**    | L'hébergeur de votre choix | `staging` | Vous                     |
| **Production** | L'hébergeur de votre choix | `main`    | Vous                     |

## Local

Local est le projet sur votre ordinateur. Il tourne dans l'[application de bureau](installation.md#the-desktop-application) uniquement : dans un navigateur, son environnement est grisé (son infobulle dit pourquoi), aucune pastille de la barre du haut n'en parle, et ses pages le disent. Dans l'application, une pastille de la barre du haut dit quand Local n'est pas relié.

Dans l'application, ouvrez l'éditeur du projet : la première fois, elle demande le dossier du clone du projet sur votre ordinateur (clonez le remote, ou téléchargez le code, et choisissez ce dossier). Puis, sur le tableau de bord de Local, **Démarrer Local** : l'application lance `pnpm install` et `pnpm bootstrap` dans un clone neuf, démarre la base si le projet en a une (Docker doit tourner), puis `pnpm dev`, et relie la console avec la clé qu'elle trouve dans `apps/api/.env`. Rien n'est collé. L'état s'y affiche (préparation, en marche, échec, avec ce que les commandes ont écrit), **Arrêter Local** l'arrête, et quitter l'application aussi. Les conteneurs de la base restent actifs.

La console lit Local directement : ni la clé ni les données ne passent par le serveur de l'outil.

Local est votre propre machine. Chaque personne d'un projet relie son propre Local, avec sa propre
clé gardée dans son navigateur : ce que l'une y fait ne touche pas les autres, et relier le vôtre ne
change pas le leur. Modifiez le code dans l'outil, ou dans VS Code ou tout autre IDE sur votre
clone : les deux travaillent sur les mêmes fichiers. Enregistrez et validez comme avec git, puis
poussez votre branche ; l'outil montre ce que vous avez poussé sur le dépôt, comme tout autre
changement.

## Dev

L'outil construit la branche `dev` et fait tourner chaque API avec une base de données à elle. Sa
page donne le commit déployé, l'état de chaque application et ses journaux. Quand un build échoue, le
code précédent continue de tourner.

Quand un déploiement de Dev échoue, sa carte montre sous le message la ligne d'erreur de l'étape en
échec, quand le journal en a une. **Voir le détail** ouvre le journal entier. Elle fait de même quand
le commit que Dev fait tourner a échoué à ses vérifications.

Une API de Dev peut prendre 1 Go de mémoire au plus. Au-delà, l'outil arrête l'API et la relance, et
la page le dit. Une étape qui remplit la mémoire trois fois de suite échoue.

Une API de Dev n’a pas d’adresse à elle : elle s’appelle depuis l’outil seulement, avec le mode test de
l’éditeur. **Documentation**, sur la page de l’API, ouvre ses routes dans une page de l’outil, pour les
personnes connectées. Pour qu’un autre programme ou un site appelle votre API, déployez-la en
[Staging](environments.md#staging-and-production).

Dev contient des données de test : le mode test peut les remettre à zéro.

Un projet n'a qu'un seul Dev, partagé par toutes les personnes qui le modifient : le serveur fait
tourner une copie du projet, pas une par personne. Ce que l'une déploie sur Dev, les autres le voient
là. Pour essayer quelque chose seul·e, utilisez votre Local.

### Variables de Dev

Le code qui lit une variable à lui, comme `CARRIER_URL`, la reçoit de **Variables**, dans les réglages
de Dev. La carte liste ce que le code attend, dit ce qui manque et quels workflows le lisent, et
**Ajouter une variable** en donne une autre. **Enregistrer** redéploie Dev avec les nouvelles valeurs.

Une valeur n'est plus jamais affichée : remplacez-la ou retirez-la. L'outil génère lui-même certaines
variables (`API_KEY`, `DATABASE_URL`, les secrets des modules) et refuse celles qu'il pose. Staging et
Production reçoivent les leurs de votre hébergeur.

### Repartir d'une base vide

Dans les réglages de Dev, **Remettre à zéro** vide sa base : les lignes des tables, les runs et les
événements. La fenêtre dit combien de lignes partent, et demande de taper le nom de l'environnement.
Les tables et le code ne changent pas, et les données de test du projet sont réécrites. Un
environnement protégé ne se remet pas à zéro.

### Quand une migration bloque Dev

| L'outil dit                                         | Que faire                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Migration refusée**                               | L'outil ne sait pas si une colonne a été renommée, ou supprimée puis créée. Répondez, puis **Écrire la migration**                                                                                                                                                                                                           |
| **Migrations en conflit**                           | Deux branches fusionnées ont changé la même chose dans les tables. **Réparer les migrations** les met l'une après l'autre, dans un commit : leur SQL ne change pas                                                                                                                                                           |
| Le déploiement a échoué à **Migrations de la base** | Les lignes de Dev refusent une migration. Réparez-les et redéployez, ou choisissez **Retirer cette migration…** : l'outil la supprime de la branche, avec celles d'après. Dev n'en a appliqué aucune, donc ses données ne changent pas. Remettez d'abord la table comme elle était, sinon la migration suivante échoue aussi |

Une migration qu'un autre environnement a pu appliquer n'est jamais retirée.

**Corriger la migration** est la page qui répond à un refus des lignes. Elle essaie les migrations que Dev n'a pas appliquées sur ses propres lignes, dans une transaction toujours annulée : rien ne change dans Dev. Elle liste d'un coup toutes les colonnes que Dev refuserait : une colonne obligatoire ajoutée à des lignes sans valeur, une clé étrangère que des lignes ne respectent pas, un type que les valeurs ne peuvent pas devenir. Elle verrouille les tables de Dev quelques secondes au plus, et dit que Dev est occupé si elle n'y arrive pas. Pour chaque colonne, vous choisissez :

- **Donner une valeur** : les lignes qui existent la prennent, saisie selon le type de la colonne (une date, un nombre, un oui ou non, une valeur d'une liste). Elle s'écrit dans le SQL de la migration, et la colonne ne garde aucune valeur par défaut. Staging et Production jouent le même SQL sur leurs propres lignes.
- **Rendre facultative** : la colonne accepte une valeur vide. Sur une clé étrangère, les lignes qui ne désignent rien sont mises à vide : la page dit combien perdent leur valeur, et ce n'est jamais le choix pris pour vous.
- **Annuler ce changement** : la colonne redevient comme la dernière version que Dev a fait tourner l'avait, ou disparaît si Dev ne l'a jamais eue. Les autres changements de sa table restent.

**Annuler la migration** remet chaque table comme cette version l'avait et retire les migrations que Dev n'a pas appliquées. Rien n'est appliqué avant la fusion : les choix s'écrivent sur la branche que vous fusionnez, dans un commit, et l'outil réécrit la migration. Une migration écrite à la main, ou qui contient une instruction qu'une transaction ne peut pas contenir, n'est pas essayée : la page le dit et n'exécute rien.

Tant qu'une migration manque, Dev garde le code précédent : le nouveau code chercherait des tables ou
des colonnes que sa base n'a pas. Le tableau de bord de Dev le dit, et **Déployer quand même** fait
tourner le nouveau code malgré tout.

## Staging et Production

L'outil ne les héberge pas : il les lit. Pour en ajouter un :

1. Déployez la branche chez l'hébergeur de votre choix. Chaque API a besoin de son propre PostgreSQL
   et de son Valkey, ou partage ceux du projet, et des variables de son `.env.example`. Sans le
   Dockerfile du projet, réglez aussi `NODE_ENV=production` : cela ferme ce qui sert au développement.
2. Donnez à toutes les API de l'environnement la même `ADMIN_API_KEY` : une valeur aléatoire de 32
   caractères ou plus. `openssl rand -hex 32` en crée une. Gardez-la comme le mot de passe de la
   base de données : qui l'a lit les données, et peut donner n'importe quel [rôle](access.md#roles).
3. Dans l'outil, créez l'environnement, avec l'adresse de chaque application et cette clé. Les
   connexions sont testées avant l'enregistrement.

En production, la documentation d'une API (`/docs`, `/docs-json`, `/docs-yaml`) ne répond qu'à la clé
admin ; tout autre appel apprend que la page n'existe pas. L'outil lit les routes de l'environnement
avec cette clé. Pour l'ouvrir à tous, pour une API publique, posez `API_DOCS=on`. Une API générée avant
cela répond encore à tout le monde, et l'outil la lit toujours.

Rien ne le déploie à votre place : quand sa branche avance, la page de surveillance de l'environnement
dit que le commit qu'il fait tourner n'est pas encore la tête de la branche, et vous déployez de
nouveau avec votre hébergeur. Dev est le seul à suivre sa branche tout seul.

Marquez-le comme **protégé**. Sa branche passe en lecture seule dans l'éditeur, et chaque action sur
ses runs vous demande de taper son nom, comme le retrait d'une application. Seul un administrateur
retire la protection ou change la branche d'un environnement protégé. Lui seul change les adresses,
la clé et les applications connectées de Production, ou retire du projet une application qu'elle
déploie.

Quand l'adresse d'une application est déjà celle d'un autre environnement, les réglages le disent :
les deux liraient les mêmes données.

Une clé ne part que vers l'adresse pour laquelle elle a été donnée : changez l'adresse, et l'outil
redemande la clé.

### Une application que l'outil n'atteint pas

Une application peut tourner là où l'outil ne l'atteint pas : une API interne, comme les
notifications de l'équipe, sur un autre serveur, sans adresse publique. Dans les réglages de
l'environnement, désactivez **Connectée à l'outil** pour elle, et donnez son adresse.

L'outil ne lui envoie alors rien : ni test de connexion, ni clé, ni erreur. Elle n'a pas de console.
Elle n'apparaît que dans la barre de navigation, et un clic donne son type, son adresse, la branche
et l'environnement. Réactivez l'interrupteur pour lui rendre sa console : son adresse demande alors
la clé de l'environnement.

Dev est déployé par l'outil, sur son propre serveur : ses applications sont toujours connectées.

## Quand un environnement ne répond pas

Quand aucune application d'un environnement ne répond, chacune de ses pages montre une seule carte
sous son titre. Le même mot et la même icône disent l'état partout : le badge de l'environnement, la
page du projet et la liste des projets.

| État             | Ce qu'il veut dire                               | Sur la carte                             |
| ---------------- | ------------------------------------------------ | ---------------------------------------- |
| En déploiement   | Le code de Dev est en cours de déploiement       | Les pages se remplissent quand il répond |
| Hors ligne       | L'outil n'arrive pas à joindre l'application     | **Réessayer**, et le déploiement de Dev  |
| Illisible        | L'application répond, mais l'outil ne la lit pas | Les réglages, ou le déploiement de Dev   |
| Sans application | Aucune application n'est reliée, ou déployée     | Les réglages, ou l'éditeur               |

Avec des sites web seuls, qui n'ont pas d'API, une page qui lit les API le dit à la place. En Local,
une clé refusée ne se corrige pas dans les réglages : l'application de bureau la donne, sur le tableau
de bord. En Staging et en Production, que vous hébergez vous-même, la carte sans application demande de
relier l'adresse et la clé d'admin de la vôtre, avec un bouton **Guide**.

Sous un état hors ligne ou illisible, la carte donne la cause :

| Cause             | Regardez                                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------- |
| Pas de réponse    | L'adresse, le pare-feu, si l'application tourne                                              |
| Clé refusée       | `ADMIN_API_KEY` diffère entre l'application et l'outil                                       |
| Admin fermée      | L'application n'a pas d'`ADMIN_API_KEY`                                                      |
| Adresse bloquée   | `ENVIRONMENT_ADDRESSES` de l'outil l'interdit                                                |
| Autre application | Deux adresses sont inversées                                                                 |
| Version ancienne  | [Mettez à jour le code de l'outil](branches.md#updating-the-code-of-the-tool) dans le projet |
