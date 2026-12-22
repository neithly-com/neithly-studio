# Projets et dépôts

Un projet, c'est un dépôt git. L'outil en garde sa propre copie, avec ou sans remote.

## Bannière et icône

La page d'un projet peut porter une bannière : une bande en haut, qui est une image ou une couleur de
la palette. Réglez-la dans les **Réglages du projet**, carte **Apparence** : **Choisir une image**
(PNG, JPEG, WebP ou GIF, 2 Mo au plus), ou une couleur en dessous ; **Retirer l'image** l'enlève.
L'icône d'un projet peut aussi être une image (256 Ko au plus, carrée) : elle prend la place de
l'icône du jeu sur la carte, la page et la barre latérale. Les fichiers SVG ne sont pas pris.

## Les réglages

Les réglages d'un projet, d'un environnement et d'une application sont découpés en cartes, une par
sujet (identité, apparence, branche…), dans une seule colonne centrée. La couleur et l'icône
montrent leur résultat pendant que vous choisissez. Tout ce qui supprime ou abandonne demande
d'abord, et dit ce qui est perdu (rouge), ce qu'il faut vérifier (orange) et ce qui reste (vert).

## La page des projets

La page d'accueil liste les projets en **Cartes** ou en **Liste**. Une carte montre ses environnements sur une ligne : ceux que le projet déploie, trois au plus (Local, propre à chacun, est laissé de côté), puis **+N** vers la page du projet, qui les montre tous ; chaque marque tourne pendant que son état est demandé, puis le montre. La liste est un tableau : un projet par ligne, une colonne par environnement pour que les états s'alignent (un mot et une icône, un tiret quand rien n'y est déployé), la date de son ouverture ici, et les accès à son éditeur, aux runs de son Dev et à ses réglages. Le choix est gardé dans ce navigateur. La recherche, les étiquettes et le groupe filtrent les deux affichages.

## Applications

Chaque dossier de `apps/` est une application. Une **API** fait tourner NestJS et le moteur de
workflows, ou FastAPI ; un **site web** est construit avec Vite. Un projet en contient 12 au plus. La page du projet montre chaque application dans chaque environnement : l'en-tête d'un environnement donne son nom (un lien vers son tableau de bord), son état dans un badge à côté du nom (sa phrase dans l'infobulle), la branche qu'il suit et un cadenas quand il est protégé ; une API montre le commit qu'elle fait tourner, avec un lien vers sa page chez l'hébergeur du dépôt distant quand l'outil le connaît, et quand ce commit a été fait, sur la même ligne, quand le dépôt l'a. Chaque environnement commence avec sa couleur et son icône, pour qu'ils ne se ressemblent jamais : Local en vert avec un ordinateur portable, Dev en bleu avec du code, Staging en ambre avec une fiole, Production en rose avec une fusée. Ses réglages les changent.

Ajoutez une API depuis la page du projet, ou avec **Nouvelle application**, sous les applications de la barre latérale dès que le projet a un dépôt : elle va dans vos changements, en brouillons, et existe
une fois commitée. Choisissez son modèle : **NestJS**, avec workflows, événements et tables, ou un
modèle qu'apporte une extension, comme **FastAPI**, en Python (importez-la d'abord, voir
[Extensions](projects.md#extensions)), avec sa santé, son API
d'administration et ses journaux, qui lit les tables du projet avec SQLAlchemy. Les workflows et les
événements restent dans les API NestJS.
La page de chaque application nomme son framework, tel que son code le dit ; une application FastAPI
n'a pas d'onglet Workflows. Son onglet **Réglages**, ouvert par l'engrenage de l'application sur la page du projet, change son nom et son groupe (choisi dans la liste, ou **Nouveau groupe…** en nomme un autre ; un groupe existe tant qu'une application y est rangée) ; son dossier et son type sont lus dans le code. Un site web, ou une application qui ne tourne pas, n'a pas d'onglets : ses réglages sont au bas de sa page.
Commitée sur la branche de Dev, elle y tourne aussitôt, avant toute fusion. Supprimée sur cette
branche, elle s'y arrête, et reste dans le projet tant que la branche par défaut l'a.

Pour retirer une application :

1. Dans l'onglet **Réglages** de l'application, sous **Zone de danger**, choisissez **Retirer…**. La
   suppression de son dossier va dans les changements de la branche de Dev.
2. Commitez-la dans l'éditeur, puis fusionnez-la dans la branche par défaut.
3. De retour au même endroit, **Supprimer…** fait alors oublier à l'outil ses adresses et ses clés, et
   ramène au projet.

L'outil trouve aussi les applications que vous ajoutez vous-même au dépôt. Il les lit sur la branche
par défaut et sur la branche de Dev. Quand il ne reconnaît pas un dossier, il dit pourquoi dans les
réglages du projet.

## Tags et groupes

Dans les réglages d'un projet, **Général** tient ce que dit sa carte sur l'accueil : une
description, des tags et un groupe. Chaque tag est une pastille du champ des tags : tapez-le puis
Entrée ou une virgule pour l'ajouter, et sa poubelle rouge (ou Retour arrière dans le champ vide) le
retire. Pendant la saisie, les tags que d'autres projets utilisent déjà sont proposés sous le champ,
pour qu'un mot s'écrive d'une seule façon ; un clic ou Entrée en prend un. Le groupe se choisit dans
une liste des groupes qui existent, ou **Nouveau groupe…** ouvre un champ pour en nommer un autre.

## Le menu des projets

Le menu des projets de la barre latérale liste les cinq projets ouverts en dernier, ceux d'un groupe sous son nom, et ouvre chacun sur l'environnement que vous y avez utilisé en dernier. **Tous les projets** mène aux autres.

## Extensions

Une extension apprend à l'outil un nouveau type d'application, comme FastAPI en Python. Elle
s'installe une fois pour toute l'instance, et chaque projet peut s'en servir. L'outil n'en fournit
aucune : NestJS et Vite sont les siens, et tout autre type, officiel compris, s'importe depuis
GitHub. Les extensions officielles sont dans `neithly-com/nocode-platform-extensions`.

- **Extensions**, en bas de la barre latérale, montre chaque extension de l'instance en carte : qui
  est derrière (officielle ou communauté), ce qu'elle apporte, sa version, et combien d'applications
  s'en servent. Avec un projet ouvert, celles qu'utilisent ses applications viennent en premier.
  Les cartes d'un type d'application ont toutes la même couleur, celles d'un module une autre, quel
  que soit le langage. Une carte ouvre la **page** de l'extension, avec son adresse et ses onglets :
  sa documentation et ses captures, ce qu'elle apporte, ses versions, les applications qui s'en
  servent, sa source et son retrait.
- **Découvrir** est la marketplace : les extensions listées dans le registre public
  `neithly-com/nocode-registry`, trouvées par un mot ou selon qui est derrière (officielle,
  vérifiée par le registre, communauté). Ouvrez-en une pour voir sa page : ce qu'elle demande
  (tables, routes, variables, adresses), ses versions, ses captures et son README, dans votre langue
  quand elle l'a. **Installer**, en haut de sa page, prend la version la plus récente que votre outil accepte, sans taper
  de dépôt ; quand la plus récente demande un outil plus récent, la page le dit. Une extension
  installée par **Importer depuis GitHub** est marquée **Non listée** : personne ne l'a vérifiée. Une
  version que le registre retire est signalée sur sa carte, et sa page demande de la mettre à
  jour.
- Un **module** est une extension d'une autre sorte : au lieu d'un type d'application, il ajoute du
  code aux applications d'un type (NestJS), comme des routes, des tables ou une façon de se
  connecter. Sa carte nomme les types auxquels il s'ajoute.
- Les nœuds qu'apporte un module s'appellent depuis le code d'un workflow comme des fonctions
  typées, par le nom du module : `BasicAuth.hashPassword({ password })`, avec
  `import { BasicAuth } from "#src/extensions"`. L'outil réécrit ce fichier et
  `packages/extension-sdk` à chaque changement d'une extension : ne les modifiez pas. Les étapes
  qui appellent encore `runExtensionNode(…)`, l'ancienne forme, sont converties en ces fonctions
  dans la même branche quand l'outil est sûr qu'elles disent la même chose ; les autres marchent
  toujours telles quelles.
- Avec un projet ouvert, la page d'un module propose **Ajouter aux applications de** ce projet :
  choisissez la branche (celle où s'ouvre l'éditeur, par défaut), les applications (celles d'un
  autre type sont grisées) et ses réglages, et la fenêtre montre ce qu'il écrirait : fichiers,
  tables, routes, variables. Le code du module va dans `packages/` ; les applications sont celles
  auxquelles il est relié. Avant le premier ajout, les tables qu'il apporte et chacune de leurs
  colonnes peuvent être renommées : seuls les noms dans la base changent, le code du module continue
  de fonctionner, et une mise à jour garde vos noms. Il s'ajoute sur une nouvelle branche faite depuis celle choisie,
  `ext/<propriétaire>--<nom>`, que vous relisez et fusionnez depuis l'éditeur comme toute branche :
  ses routes et ses variables ne sont sur la vôtre qu'une fois fusionnée. Une fois là, ses tables et
  les routes de l'onglet Routes de l'API portent une étiquette à son nom ; les autres sont celles du projet.
- **Un module est refusé**, avant toute écriture, quand il se branche sur quelque chose que
  l'application n'a pas, ou quand un autre module de la même application répond déjà à l'une de ses
  routes. La fenêtre nomme la route et le module : donnez un autre chemin à cette route depuis
  **Routes** du module déjà là, fusionnez cette branche, puis ajoutez l'autre. Il en va de même d'un
  nouveau chemin qu'un autre module a déjà.
- Un module déjà sur la branche choisie s'ouvre avec ses applications et ses réglages : la même
  fenêtre le met à jour vers la version de l'instance, ou applique de nouveaux réglages. Un fichier
  que vous avez modifié garde votre changement là où la nouvelle version n'y touche pas ; là où les
  deux ont changé les mêmes lignes, il est écrit avec les deux, entre marqueurs de conflit, et la
  fenêtre le liste : réglez-le dans l'éditeur avant de fusionner la branche.
- **Retirer de** ce projet, en bas de la même fenêtre, enlève le module sur une nouvelle branche,
  `ext/<propriétaire>--<nom>-removal` : son paquet et ce qui relie le projet à lui. Ses tables
  restent, avec leurs lignes, pour qu'un nouvel ajout les retrouve. Pour les supprimer aussi, cochez
  la case et tapez son nom : la prochaine migration les supprime.
- **Routes**, à côté, change le chemin, qui peut appeler (tout le monde, la clé de l'API, un
  utilisateur connecté) et la limite de débit de chaque route du module, sur une nouvelle branche
  `ext/<propriétaire>--<nom>-routes`. Un champ laissé vide garde ce que dit le module. Ces
  changements vivent dans `nocode.extensions.json`, pas dans les fichiers du module : une mise à
  jour les garde, sauf pour une route que la nouvelle version n'a plus.
- **Importer une extension** lit un dépôt GitHub public, comme
  `neithly-com/nocode-platform-extensions`, à sa dernière version ou à celle que vous choisissez, et
  liste les extensions qu'il contient, chacune par son dossier (FastAPI est `app-kinds/fastapi`).
  Choisissez-en une et installez-la. Une extension est connue par son propriétaire et son nom
  (`neithly-com/basic-auth`) : deux extensions du même nom de deux propriétaires sont deux
  extensions. Celle qui demande une version plus récente de l'outil, ou qui apporte un type
  d'application dont une autre extension apporte déjà le nom, ne peut pas être installée : la liste
  dit pourquoi. Quand une version précédente marche avec votre version de l'outil, la liste la
  propose, et **Mettre à jour** sur sa carte fait de même.
- Ouvrez une carte pour voir son détail : les outils qu'elle télécharge au premier besoin (Python,
  uv…), d'où elle vient, les applications qui s'en servent. Quand son dépôt a une version plus
  récente, **Mettre à jour** l'installe : les applications déjà faites gardent leur code.
- **Désinstaller** est refusé tant qu'une application s'en sert : retirez d'abord l'application.
  Les outils qu'elle a téléchargés partent avec elle, sauf si une autre extension s'en sert.
- Une application dont l'extension n'est pas installée n'est nommée que par sa famille, et Dev ne la
  démarre pas : son déploiement le dit. Importez de nouveau l'extension pour la faire tourner.
- Pour écrire votre propre module, `pnpm nocode extension init <dossier> --id <propriétaire>/<nom>`
  en démarre un. `pnpm nocode extension build` écrit ses plans depuis son `extension.ts`, et
  `pnpm nocode extension check` dit ce qui manque avant de le publier : une description, une
  licence, un README, une icône PNG de 256 × 256, des plans pas à jour, une permission non
  déclarée, un branchement que ses applications n'ont pas.

## Avec ou sans remote

Sans remote, le code ne vit que dans l'outil : [sauvegardez son volume](installation.md#back-up),
ou téléchargez le code depuis **Réglages du projet › Dépôt**.

Pour relier un remote, créez un dépôt vide chez votre hébergeur, et un jeton qui peut lire et pousser.
Donnez les deux dans les réglages : l'adresse dans son champ, le jeton une seule fois, dans la fenêtre
de **Indiquer le jeton**. L'adresse est en `https`, sans identifiants : le jeton est chiffré et n'est
plus jamais montré ; le formulaire dit seulement qu'il est indiqué. **Remplacer le jeton** ouvre la
même fenêtre.

Une fois relié, **Connexion** dit si le dépôt répond avec le jeton : connecté, jeton refusé (à
remplacer), ou dépôt qui ne répond pas. C'est demandé à chaque ouverture de l'onglet, et à nouveau
avec le bouton à côté. Cela vérifie que le jeton lit le dépôt ; un jeton qui peut lire sans pouvoir
pousser passe, et le premier push le dit.

Vous pouvez aussi partir d'un dépôt existant, fait par l'outil ou écrit à la main selon ses
[conventions](your-code.md#conventions).

En haut de chaque page d'un projet, un badge dit si le serveur d'exécution répond, et un autre si un
remote est relié. Un clic sur le badge du serveur montre la branche par défaut, le nombre de
branches, le remote et quand il a été lu pour la dernière fois, avec un lien vers les réglages du
dépôt.

## Branches

| Branche   | Suivie par   | D'où viennent ses changements |
| --------- | ------------ | ----------------------------- |
| `dev`     | Local et Dev | Vos commits                   |
| `staging` | Staging      | Une fusion de `dev`           |
| `main`    | Production   | Une fusion de `staging`       |

C'est le réglage par défaut. Les branches se créent, se téléchargent et se suppriment dans l'éditeur,
depuis son menu des branches ([Fusionner des branches](editor.md#merge-branches)), pas dans les
réglages. Changez la branche d'un environnement dans ses réglages (**Réglages de
l'environnement**, dans la navigation). La branche d'un environnement **protégé** est en lecture
seule dans l'éditeur.

Avec un dépôt distant sur GitHub ou GitLab, **Réglages du projet › Dépôt** dit aussi, pour la branche
de chaque environnement, sous la réponse de l'outil, si l'hébergeur la protège : l'outil interroge l'API de l'hébergeur, avec le
jeton du dépôt, et n'y change jamais une règle. Une branche que l'outil protège et que l'hébergeur
laisse ouverte est signalée, puisque c'est chez l'hébergeur qu'un push est refusé. Un jeton qui ne
peut pas lire les protections affiche « Hébergeur : non lue », avec la raison ; les autres hébergeurs
n'affichent rien.

## Fusionner des branches

L'outil n'a pas de demandes de fusion : une branche se fusionne dans une autre depuis l'éditeur, avec
git, et une pull request, si vous voulez une revue, s'ouvre chez votre hébergeur (GitHub, GitLab…).
Voir [Fusionner des branches](editor.md#merge-branches).

La fusion dit ce qu'elle fait aux lignes déjà présentes, nomme chaque application qu'elle retire de
la cible (sans son `package.json`, l'outil ne la construit ni ne la déploie plus), et attend pendant
que l'outil écrit la migration du dernier commit. Quand cette migration n'a pas pu s'écrire, parce que
l'outil doit savoir si une colonne a été renommée par exemple, la fusion est refusée vers la branche
d'un environnement protégé ; vers une autre branche, elle reste possible, et la question suit le code
là-bas. Une fusion ne déploie rien d'elle-même : c'est votre hébergement qui le fait, en suivant la
branche.

## Mettre à jour le code de l'outil

Un projet contient sa propre copie du moteur de workflows et de l'API d'administration. Quand
l'outil en apporte une nouvelle version, l'onglet **Mise à jour** des **Réglages du projet** propose
la mise à jour. Elle vient comme une branche à relire et fusionner, et garde ce que vous avez changé.

L'onglet compare la branche que Dev fait tourner dès qu'il s'ouvre (choisissez-en une autre au-dessus).
Il dit quand l'outil y a écrit son code pour la dernière fois, et si la branche est à jour. Avant que la
branche soit faite, il dit ce que la mise à jour touche, par sorte de fichier (le
moteur de workflows, l'API d'administration, les migrations de la base, la configuration, les autres
fichiers), depuis quand le projet n'a pas le code de l'outil, et, pour chaque sorte, ce que veut dire
la prendre ou non. Elle signale un risque plus élevé quand des fichiers ont été changés par vous et
par l'outil, ou quand une migration de la base l'accompagne. Le risque vient en premier, dans un bloc orange ;
chaque sorte de fichier est une carte à ouvrir pour lire ce que veut dire prendre la mise à jour ou
non ; les fichiers à régler sont des cartes à part, qui disent chacune si elles sont réglées.
