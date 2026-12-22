# Installation

L'outil, c'est une image Docker et un volume. L'image contient la console, l'API, le serveur
d'exécution, PostgreSQL et Valkey.

## Avant de commencer

L'outil n'a pas de comptes. Quiconque atteint son adresse voit les projets, lit leur code et commite
dans leurs dépôts. Ne l'ouvrez pas à tout internet : passez par un VPN (Tailscale, WireGuard), avec
les ports 80 et 443 fermés à l'extérieur, ou mettez un proxy d'accès devant.

## 1. Préparer le serveur

Installez [Docker Engine](https://docs.docker.com/engine/install/). Puis deux réglages valent la
peine :

- Docker ne fait pas tourner les journaux des conteneurs par défaut. Mettez
  `{"log-driver": "local"}` dans `/etc/docker/daemon.json`, puis lancez `sudo systemctl restart docker`.
- Valkey a besoin que Linux ne lui refuse pas de mémoire quand il sauvegarde. Mettez
  `vm.overcommit_memory = 1` dans `/etc/sysctl.d/valkey.conf`, puis lancez `sudo sysctl --system`.

## 2. Lancer l'outil

L'image est publiée sous `ghcr.io/neithly-com/nocode-platform`. `latest` est la dernière version. La
façon que nous recommandons est Docker Compose, avec l'outil et son updater (le conteneur qui fait
marcher le bouton **Mettre à jour l'outil** de la console). Mettez ceci dans `compose.yaml`, et un
secret de 16 caractères ou plus dans `.env` à côté (`UPDATER_SECRET=…`), puis lancez
`docker compose up -d` :

```yaml
services:
  nocode:
    image: ghcr.io/neithly-com/nocode-platform:latest
    container_name: nocode
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes: ["nocode-data:/data"]
    environment:
      SITE_ADDRESS: tool.example.com
      UPDATER_URL: http://updater:3300
      UPDATER_SECRET: ${UPDATER_SECRET}
  # Remplace l'outil par son image plus récente quand un administrateur le demande (voir « Mettre à jour »).
  # Il tient le socket Docker, pas l'outil : ne publiez jamais son port.
  updater:
    image: ghcr.io/neithly-com/nocode-platform:latest
    container_name: nocode-updater
    restart: unless-stopped
    entrypoint: ["node", "/app/updater/src/main.ts"]
    volumes: ["/var/run/docker.sock:/var/run/docker.sock", "./backups:/backups"]
    environment:
      UPDATER_SECRET: ${UPDATER_SECRET}
volumes:
  nocode-data:
    name: nocode-data
```

Sans Compose, ou sans l'updater, l'outil seul tient en une commande :

```bash
docker run -d --name nocode --restart unless-stopped \
  -p 80:80 -p 443:443 -v nocode-data:/data \
  -e SITE_ADDRESS=tool.example.com \
  ghcr.io/neithly-com/nocode-platform:latest
```

Sur votre propre machine, sans domaine, remplacez le `docker run` par celui-ci, puis ouvrez
<http://localhost:8080> :

```bash
docker run -d --name nocode --restart unless-stopped \
  -p 127.0.0.1:8080:80 -v nocode-data:/data ghcr.io/neithly-com/nocode-platform:latest
```

### Une autre version

| Tag              | Ce que c'est                                           |
| ---------------- | ------------------------------------------------------ |
| `latest`         | La dernière version, faite depuis `main`               |
| `v2026.12.20`, … | Une version donnée, pour y rester                      |
| `staging`        | Ce qui est testé avant la prochaine version            |
| `dev`            | Chaque changement dès qu'il est fusionné : peut casser |

L'outil suit la branche dont son image est faite, et signale les nouvelles versions de cette
branche. Pour construire l'image vous-même depuis le dépôt, ce qui prend quelques minutes :

```bash
git clone https://github.com/neithly-com/nocode-platform.git
cd nocode-platform
docker build -t nocode .
```

Utilisez ensuite `nocode` à la place du nom de l'image. Une image construite ainsi ne connaît pas
sa version : mettez-la à jour depuis ses sources.

### Réglages

Aucun n'est obligatoire. À son premier démarrage, l'outil crée ses secrets et sa base de données.

| Variable                        | Effet                                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_ADDRESS`                  | Le domaine de l'outil, qui pointe vers le serveur. Caddy obtient son certificat HTTPS. Sans lui, l'outil répond en http sur le port 80                                          |
| `ALLOWED_HOSTS`                 | D'autres noms auxquels l'outil répond, séparés par des virgules, comme le nom du serveur dans votre VPN. Il refuse une page servie sous tout autre nom, contre le DNS rebinding |
| `ENVIRONMENT_ADDRESSES`         | `public` : l'outil ne se connecte qu'à des environnements sur internet, jamais au serveur ni à son réseau. `any` par défaut                                                     |
| `LOG_LEVEL`                     | Le niveau des journaux : `info` par défaut                                                                                                                                      |
| `UPDATE_CHECK`                  | `off` : l'outil ne demande jamais à GitHub si une version plus récente est sortie. Sans internet, il n'affiche rien de toute façon                                              |
| `UPDATE_CHANNEL`                | La branche dont l'outil signale les nouvelles versions, à la place de celle de son image : `staging`, `dev`…                                                                    |
| `UPDATER_URL`, `UPDATER_SECRET` | L'updater à côté de l'outil et son secret, ensemble : ils activent le bouton de mise à jour de la console (voir « Depuis la console » plus bas)                                 |
| `GITHUB_CLIENT_ID`              | Avec `GITHUB_CLIENT_SECRET` : l'OAuth App qui permet de se connecter avec GitHub (voir « Se connecter avec GitHub » plus bas). Sans elles, le bouton n'est pas montré           |
| `GITHUB_CLIENT_SECRET`          | Le secret de cette OAuth App. Gardez-le hors du dépôt                                                                                                                           |

Derrière une plateforme qui tient déjà les ports 80 et 443 (Coolify, Dokploy…), laissez
`SITE_ADDRESS` de côté, envoyez la plateforme vers le port 80 du conteneur, et mettez le domaine dans
`ALLOWED_HOSTS`. La plateforme s'occupe du HTTPS.

## 3. Vérifier

```bash
docker ps
docker logs nocode
```

Le conteneur est `healthy` dès que l'API répond.

## 4. Créer le premier compte

Ouvrez l'outil : il demande le premier compte, qui en est l'administrateur. Donnez un nom, une adresse e-mail et
un mot de passe de 8 caractères au moins. Dès lors, chacun se connecte, et **Se déconnecter** est dans le
menu de votre nom, en bas de la barre latérale. Créez alors [votre premier projet](first-project.md).

Tant que ce compte n'existe pas, quiconque atteint l'adresse de l'outil peut le créer : créez-le dès
que l'outil tourne, et après la mise à jour d'un outil qui n'avait pas encore de comptes.

## 5. Inviter des personnes

Un administrateur ouvre **Personnes** dans la barre latérale. Chaque personne a un rôle :

- **Administrateur** voit tous les projets, en crée et gère les personnes. Il en reste toujours un au moins.
- **Développeur** modifie le code, déploie et agit sur les runs de ses projets.
- **Lecteur** lit ses projets et ne change rien : les pages montrent tout ce qu'elles contiennent, avec la
  mention **Lecture seule** en haut, sans les boutons qui écrivent.

Un développeur ou un lecteur ne voit que les projets qu'un administrateur lui donne : les autres ne sont nulle
part dans sa console. Seul un administrateur crée un projet.

Pour inviter quelqu'un, choisissez **Inviter quelqu'un**, prenez un rôle et cochez les projets, puis
**Créer le lien** et donnez-le à la personne comme vous voulez : aucun e-mail n'est envoyé. Le lien ne
sert qu'une fois et prend fin après 7 jours. La personne l'ouvre, donne un nom, une adresse e-mail et
un mot de passe, et se retrouve connectée, avec ses projets. **Invitations en attente** liste les liens
qui n'ont pas servi, avec leur rôle, leurs projets, qui les a faits et quand : copiez-y un lien de
nouveau, ou révoquez-le.

Le crayon d'une personne change son rôle et ses projets.

Après la mise à jour d'une version où chacun voyait tous les projets, les développeurs et les lecteurs
n'en voient aucun tant qu'un administrateur ne leur a pas donné les leurs : **Personnes** les marque
**Aucun projet**. Un lien fait avant cette mise à jour fonctionne toujours, mais ne peut plus être
affiché : révoquez-le et faites-en un autre si vous l'avez perdu.

Autres choses qu'un administrateur fait à quelqu'un d'autre, depuis le **…** de sa ligne dans **Personnes** :

- **Réinitialiser le mot de passe** : fait un lien pour quelqu'un qui a oublié le sien. Il ne sert qu'une
  fois et prend fin au bout d'une heure. Cocher **Arrêter le mot de passe actuel** déconnecte aussi la
  personne partout, tout de suite, pour un compte qui pourrait être en d'autres mains. Aucun e-mail
  n'est envoyé : donnez le lien comme vous voulez, il n'est montré qu'une fois.
- **Désactiver le compte** : la personne est déconnectée tout de suite et ne peut plus se connecter, ni par mot de
  passe, clé d'accès, GitHub ou clé d'API, jusqu'à ce que vous le **Réactiviez**. Rien de ce qu'elle a
  fait n'est perdu.
- **Transmettre le rôle d'administrateur** : elle devient administrateur et vous devenez développeur, en un seul geste.
  Vous gardez tous les projets.
- **Retirer de l'outil** : la personne est déconnectée tout de suite et son compte est fermé ; ce
  qu'elle a fait dans les projets reste.

**Activité**, en bas de la page, liste les connexions et changements sensibles de tous les comptes (mot de passe, adresse,
rôle, clés d'accès, GitHub, appareils déconnectés), gardés 180 jours.

Un nouveau mot de passe fait 8 caractères au moins, n'est pas de ceux que tout le monde essaie
(`password123`, `12345678`…) et n'est pas fait du nom ou de l'adresse e-mail de la personne.

## 6. Se connecter avec une clé d'accès

Dans **Compte**, **Clés d'accès** liste les clés d'accès de votre compte. Donnez un nom à l'une
(l'appareil, par exemple) et choisissez **Faire une clé d'accès** : le navigateur demande votre
empreinte, votre visage, un code ou votre gestionnaire de mots de passe. Sur l'écran de connexion,
**Se connecter avec une clé d'accès** vous connecte ensuite sans mot de passe à taper. Une clé d'accès
ne sert qu'à l'adresse de l'outil où elle a été faite, en HTTPS (ou sur localhost) : si l'outil change
de nom, refaites vos clés d'accès, et connectez-vous en attendant avec votre mot de passe.

## 7. Se connecter avec GitHub

Facultatif. Dans GitHub, **Settings → Developer settings → OAuth Apps → New OAuth App** : donnez le
nom que vous voulez, votre site comme page d'accueil et, comme URL de rappel d'autorisation, l'adresse
de l'outil suivie de `/api/session/github/callback` (par exemple
`https://outil.exemple.com/api/session/github/callback`). Copiez l'identifiant client, faites un secret
client, et donnez les deux à l'outil sous les noms `GITHUB_CLIENT_ID` et `GITHUB_CLIENT_SECRET`, puis
redémarrez-le.

L'écran de connexion propose alors **Se connecter avec GitHub**. Un compte GitHub est relié à un
compte par son propriétaire, jamais par déduction : connecté, ouvrez **Compte**, **GitHub**, et
choisissez **Relier GitHub** ; ou choisissez **Rejoindre avec GitHub** sur une invitation, qui fait le
compte à partir de votre nom GitHub et de votre adresse e-mail vérifiée, sans mot de passe. Un compte
GitHub que personne n'a relié ne connecte rien. Un compte fait avec GitHub n'a pas de mot de passe :
faites une clé d'accès avant d'en détacher GitHub.

## L'application de bureau

Si vous préférez une fenêtre à part à un onglet de votre navigateur, installez l'application de
bureau. C'est la même console, dans une fenêtre : elle ne contient aucun serveur, l'outil doit donc
tourner d'abord (étapes 1 à 4).

1. Téléchargez l'installeur de votre système : le bouton discret **Application bureau** à droite de
   la barre du haut (il disparaît une fois pressé : un navigateur ne sait pas que l'application est
   installée), dans l'outil, **Préférences**, **Application de bureau**, ou la [dernière version](https://github.com/neithly-com/nocode-platform/releases/latest) : `.exe` pour
   Windows, `.dmg` pour macOS, `.AppImage` pour Linux (`chmod +x`, puis lancez-le). Un outil qui
   suit `staging` ou `dev` propose les installeurs de cette branche, refaits à chaque push.
2. Ouvrez-le. Les installeurs ne sont pas encore signés, le système prévient donc la première fois :
   sous Windows, **Informations complémentaires** puis **Exécuter quand même** ; sous macOS, clic droit
   sur l'application, **Ouvrir**.
3. L'application ouvre `http://localhost:8080`. Si votre outil est ailleurs, ou ne répond pas, elle
   demande son adresse. **Fichier → Change the server…** (`Ctrl Maj S`, `Cmd Maj S` sous macOS) la
   redemande.

Local, le projet sur votre ordinateur, ne tourne que dans l'application (voir [Environnements](environments.md#local)). L'adresse est gardée sur votre machine. Un lien vers un autre site s'ouvre dans votre navigateur.
L'application ne se met pas encore à jour seule : téléchargez le nouvel installeur après une version.

## Ce qui tourne dans le conteneur

| Processus           | Utilisateur | Rôle                                                              |
| ------------------- | ----------- | ----------------------------------------------------------------- |
| Caddy               | `caddy`     | Le site, et `/api` ; le seul joignable de l'extérieur             |
| API                 | `nocode`    | Les projets ; la seule à lire les secrets de l'outil              |
| Serveur d'exécution | root        | Dépôts, vérifications et Dev, chacun sous l'utilisateur du projet |
| PostgreSQL          | `postgres`  | La base de l'outil, et une par projet pour Dev                    |
| Valkey              | `valkey`    | Réveille les workflows de Dev                                     |

## Mettre à jour

La console signale une version plus récente : **Préférences → Version de l'outil** montre la version
en cours, la plus récente, ce qu'elle apporte et les commandes ci-dessous, et la barre latérale
affiche un lien « Nouvelle version » tant que vous ne l'avez pas installée. L'outil suit la branche
dont son image est faite (`main`, les versions, pour `latest`) ; `UPDATE_CHANNEL` en fait suivre une
autre. Il interroge GitHub une fois par jour, et ne dit rien s'il ne peut pas l'atteindre.
`UPDATE_CHECK=off` l'en empêche.

La nouvelle version migre la base à son démarrage, et ne peut pas revenir en arrière. Copiez d'abord
la base :

```bash
docker exec -u postgres nocode pg_dump -Fc nocode > before.dump
docker pull ghcr.io/neithly-com/nocode-platform:latest
docker rm -f nocode
```

Avec Compose, lancez plutôt `docker compose pull && docker compose up -d`. Sinon lancez le même
`docker run` qu'au début. Le volume `nocode-data` garde tout. Tirez le tag dont
vous êtes parti : `staging`, `dev` ou une version. Une image construite vous-même se met à jour avec
`git pull`, puis `docker build -t nocode .`, à la place de `docker pull`.

### Depuis la console

Avec le fichier Compose de l'étape 2, l'updater est déjà là. Sans lui, il n'y a pas de bouton, et la
section le dit : vous mettez à jour à la main, comme plus haut. Un outil lancé depuis ses sources ne
connaît pas sa version et n'a pas de bouton non plus : mettez-le à jour avec `git pull`, puis
relancez-le. Un conteneur **updater** à côté de l'outil le
remplace pour vous, quand un administrateur choisit **Mettre à jour l'outil** dans **Préférences → Version
de l'outil**. L'outil ne tient jamais le socket Docker : seul l'updater le tient, gardez-le donc sur
un réseau privé et ne publiez jamais son port.

Pour en ajouter un à un outil lancé avec `docker run` :

```bash
docker network create nocode-net
docker network connect nocode-net nocode
docker run -d --name nocode-updater --restart unless-stopped --network nocode-net \
  -v /var/run/docker.sock:/var/run/docker.sock -v /srv/nocode-backups:/backups \
  -e UPDATER_SECRET=<un secret de 16 caractères ou plus> \
  --entrypoint node ghcr.io/neithly-com/nocode-platform:latest /app/updater/src/main.ts
```

Donnez ensuite à l'outil le même secret et l'adresse de l'updater, et refaites son conteneur avec eux
(`docker rm -f nocode`, puis le même `docker run` qu'au début, avec
`-e UPDATER_URL=http://nocode-updater:3300 -e UPDATER_SECRET=<le même secret>` et
`--network nocode-net`).

Une mise à jour arrête l'outil quelques minutes : l'updater télécharge l'image, arrête l'outil, copie
tout son volume dans le dossier `backups` (les trois dernières copies sont gardées, aussi grosses
que le volume), refait le conteneur avec les mêmes réglages (un conteneur Compose le reste), et
attend qu'il soit en bonne santé. Si
la nouvelle version ne démarre pas bien, la précédente est relancée et la console le dit, avec le nom
de la sauvegarde. **La base n'est pas restaurée toute seule** : la nouvelle version a pu la
modifier, et la sauvegarde est à vous de l'utiliser. L'updater n'est pas mis à jour par ce bouton :
lancez `docker compose pull updater && docker compose up -d updater` de temps en temps.

## Sauvegarder

`nocode-data` est la seule chose à sauvegarder : la base, les dépôts (la seule copie du code d'un
projet sans remote), les certificats et les secrets. Outil arrêté, et sans ce qu'il peut refaire :

```bash
docker stop nocode
docker run --rm -v nocode-data:/data -v "$PWD":/backup debian:trixie-slim \
  tar czf /backup/nocode-data.tar.gz \
  --exclude='./workspaces/*/work' --exclude='./workspaces/*/.pnpm-store' \
  --exclude='./workspaces/*/.cache' --exclude='./workspaces/*/.local' -C /data .
docker start nocode
```

Pour la restaurer, sur un volume vide, outil arrêté :

```bash
docker run --rm -v nocode-data:/data -v "$PWD":/backup debian:trixie-slim \
  tar xzpf /backup/nocode-data.tar.gz --numeric-owner -C /data
```

La sauvegarde contient vos secrets : gardez-la là où vous garderiez des mots de passe. Si vous ne
copiez que la base, copiez aussi `/data/secrets.json`, sans lequel aucune clé enregistrée ne peut
plus être ouverte :

```bash
docker exec nocode cat /data/secrets.json
```
