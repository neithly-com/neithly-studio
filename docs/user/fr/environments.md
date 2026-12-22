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

### Quand une migration bloque Dev

| L'outil dit                                         | Que faire                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Migration refusée**                               | L'outil ne sait pas si une colonne a été renommée, ou supprimée puis créée. Répondez, puis **Écrire la migration**                                                                                                                                                                                                           |
| **Migrations en conflit**                           | Deux branches fusionnées ont changé la même chose dans les tables. **Réparer les migrations** les met l'une après l'autre, dans un commit : leur SQL ne change pas                                                                                                                                                           |
| Le déploiement a échoué à **Migrations de la base** | Les lignes de Dev refusent une migration. Réparez-les et redéployez, ou choisissez **Retirer cette migration…** : l'outil la supprime de la branche, avec celles d'après. Dev n'en a appliqué aucune, donc ses données ne changent pas. Remettez d'abord la table comme elle était, sinon la migration suivante échoue aussi |

Une migration qu'un autre environnement a pu appliquer n'est jamais retirée.

Tant qu'une migration manque, Dev garde le code précédent : le nouveau code chercherait des tables ou
des colonnes que sa base n'a pas. Le tableau de bord de Dev le dit, et **Déployer quand même** fait
tourner le nouveau code malgré tout.

## Staging et Production

L'outil ne les héberge pas : il les lit. Pour en ajouter un :

1. Déployez la branche chez l'hébergeur de votre choix. Chaque API a besoin de son propre PostgreSQL
   et de son Valkey, ou partage ceux du projet, et des variables de son `.env.example`.
2. Donnez à toutes les API de l'environnement la même `ADMIN_API_KEY` : une valeur aléatoire de 32
   caractères ou plus. `openssl rand -hex 32` en crée une.
3. Dans l'outil, créez l'environnement, avec l'adresse de chaque application et cette clé. Les
   connexions sont testées avant l'enregistrement.

Rien ne le déploie à votre place : quand sa branche avance, la page de surveillance de l'environnement
dit que le commit qu'il fait tourner n'est pas encore la tête de la branche, et vous déployez de
nouveau avec votre hébergeur. Dev est le seul à suivre sa branche tout seul.

Marquez-le comme **protégé**. Sa branche passe en lecture seule dans l'éditeur, et chaque action sur
ses runs vous demande de taper son nom.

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

## Événements

**Événements** liste les événements d'un environnement : ce qui émet chacun, ce qu'il lance et ce qui
l'attend. Cherchez par nom, ne gardez que les événements qui ne lancent rien, que rien n'émet ou que
quelque chose attend, et cliquez un nom pour le lire dans un panneau à côté de la liste, chaque
workflow étant un lien vers sa page. La page **Flux** ouvre le même panneau quand vous cliquez un
événement.

## Le flux

**Flux** dessine comment les workflows d'un environnement s'enchaînent, tels que chaque API se
décrit. **Graphe**, la vue qui s'ouvre, les pose sur un canevas de gauche à droite : ce qui lance
chaque workflow (une route, une planification, un événement de l'extérieur), le workflow, les
événements qu'il émet, et les workflows qu'ils lancent. Une ligne en pointillés va d'un événement à
un workflow qui l'attend, et dit « débloque l'attente » quand vous pointez l'un des deux. Glissez le
fond pour vous déplacer, zoomez avec − et + (ou les touches `-`, `+` et `0` quand le canevas a le
focus), et **Ajuster** montre toute la largeur. Cliquez un workflow ou un événement pour le lire dans
un panneau à côté ; un départ ouvre son workflow. Le filtre entoure ce qu'il trouve et grise le
reste ; une application choisie grise les autres. **Chaînes** montre la même chose en une ligne par
chaîne, groupées par l'API où elles commencent, chaque chaîne repliable.

## Variables qui manquent à l’environnement

Chaque API liste les variables qu’elle attend dans son `.env.example`. Une ligne avec une valeur
(`STRIPE_KEY=sk_test_…`) est une variable que l’environnement doit définir ; une ligne sans valeur
(`ADMIN_API_KEY=`) est facultative.

Certaines sont attendues alors que leur ligne n'a pas de valeur : les secrets d'un module
(`BASIC_AUTH_SECRET`), les variables d'un module qui n'ont pas de valeur par défaut, et `API_KEY` dès
qu'une route de l'application demande la clé. Une variable d'un module écrite avec sa valeur par défaut
est facultative.

Quand une API d’un environnement n’a pas de valeur pour certaines, son tableau de bord dit lesquelles, par
leur nom, dans une section **Variables**. L’outil lit le `.env.example` de la branche que l’environnement
fait tourner, et chaque API répond avec les noms qui lui manquent. **L’outil ne lit, ne garde ni n’affiche
jamais une valeur** : à renseigner là où l’environnement est hébergé. La section disparaît dès que rien ne
manque.

Elle ne dit rien quand l’environnement ne peut pas répondre : une API d’une ancienne version (voir le
tableau ci-dessous), ou qui ne répond pas.

## Vérifier votre code

`nocode check` lit le code de votre copie de travail comme le fait l’éditeur et liste ses problèmes, un
par ligne avec son fichier et sa ligne. Il n’a besoin ni du réseau ni d’une clé, et ne change rien.

```bash
pnpm nocode check
```

Une erreur (un workflow déclaré deux fois, par exemple) le fait sortir avec le code 1 ; les
avertissements sont affichés et ne le font pas échouer. Il sort avec 2 si le dossier ne peut pas être
lu. `--json` donne la même chose en JSON, pour une CI, et `--root <dossier>` lit un autre dossier que
le dossier courant.

## Vérifier un environnement avant de déployer

`nocode check --env <environnement>` compare le code que vous allez déployer avec ce qui tourne là.
Il lit votre arbre de travail et l’API d’administration de l’environnement, et ne change rien.

Dites où tourne l’environnement dans `nocode.json`, à la racine du dépôt : l’adresse de chaque
application de `apps/`. Il ne contient aucune clé.

```json
{
  "environments": {
    "staging": {
      "applications": {
        "api": "https://api.staging.example.com",
        "billing": "https://billing.staging.example.com"
      }
    }
  }
}
```

La clé d’administration de l’environnement (`ADMIN_API_KEY`) va dans la variable
`NOCODE_KEY_<NOM>`, ici `NOCODE_KEY_STAGING`. Puis, depuis le dépôt de l’outil :

```bash
NOCODE_KEY_STAGING=… pnpm nocode check --env staging
```

Il dit, pour chaque application, les variables que son `.env.example` attend et pour lesquelles
l’environnement n’a pas de valeur (leur nom seulement, comme sur le tableau de bord), et les runs non
terminés qu’un déploiement laisserait **bloqués · version manquante** : des runs d’une version de
workflow dont le code n’est plus dans `apps/`. Gardez cette version à côté de la nouvelle, comme le
fait l’éditeur, ou annulez d’abord ces runs. Les runs déjà bloqués sont listés aussi, et ne font pas
échouer la vérification.

| Code de sortie | Veut dire                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| 0              | Rien ne gêne un déploiement                                                                                   |
| 1              | Un déploiement casserait quelque chose : variables manquantes, ou runs privés de leur code                    |
| 2              | Quelque chose n’a pas pu être vérifié (une application ne répond pas, ou est trop ancienne), ou mauvais appel |

`--json` écrit la même chose en JSON, pour une CI. `--root <dossier>` lit un autre dossier que le dossier courant.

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
de bord.

Sous un état hors ligne ou illisible, la carte donne la cause :

| Cause             | Regardez                                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------- |
| Pas de réponse    | L'adresse, le pare-feu, si l'application tourne                                              |
| Clé refusée       | `ADMIN_API_KEY` diffère entre l'application et l'outil                                       |
| Admin fermée      | L'application n'a pas d'`ADMIN_API_KEY`                                                      |
| Adresse bloquée   | `ENVIRONMENT_ADDRESSES` de l'outil l'interdit                                                |
| Autre application | Deux adresses sont inversées                                                                 |
| Version ancienne  | [Mettez à jour le code de l'outil](projects.md#updating-the-code-of-the-tool) dans le projet |
