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

L'image n'est pas encore publiée : construisez-la depuis le dépôt. Cela prend quelques minutes.

```bash
git clone https://github.com/NachtTheFerret/nocode-platform.git
cd nocode-platform
docker build -t nocode .
docker run -d --name nocode --restart unless-stopped \
  -p 80:80 -p 443:443 -v nocode-data:/data \
  -e SITE_ADDRESS=tool.example.com \
  nocode
```

Sur votre propre machine, sans domaine, remplacez le `docker run` par celui-ci, puis ouvrez
<http://localhost:8080> :

```bash
docker run -d --name nocode --restart unless-stopped \
  -p 127.0.0.1:8080:80 -v nocode-data:/data nocode
```

### Réglages

Aucun n'est obligatoire. À son premier démarrage, l'outil crée ses secrets et sa base de données.

| Variable                | Effet                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_ADDRESS`          | Le domaine de l'outil, qui pointe vers le serveur. Caddy obtient son certificat HTTPS. Sans lui, l'outil répond en http sur le port 80                                          |
| `ALLOWED_HOSTS`         | D'autres noms auxquels l'outil répond, séparés par des virgules, comme le nom du serveur dans votre VPN. Il refuse une page servie sous tout autre nom, contre le DNS rebinding |
| `ENVIRONMENT_ADDRESSES` | `public` : l'outil ne se connecte qu'à des environnements sur internet, jamais au serveur ni à son réseau. `any` par défaut                                                     |
| `LOG_LEVEL`             | Le niveau des journaux : `info` par défaut                                                                                                                                      |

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

Ouvrez l'outil : il demande le premier compte, qui en est l'admin. Donnez un nom, une adresse e-mail et
un mot de passe de 8 caractères au moins. Dès lors, chacun se connecte, et **Se déconnecter** est en bas
de la barre latérale. Créez alors [votre premier projet](first-project.md).

Tant que ce compte n'existe pas, quiconque atteint l'adresse de l'outil peut le créer : créez-le dès
que l'outil tourne, et après la mise à jour d'un outil qui n'avait pas encore de comptes.

## 5. Inviter des personnes

Un admin ouvre **Personnes** dans la barre latérale. Chaque personne a un rôle, qu'un admin change
là :

- **Admin** fait tout, et gère les personnes. Il en reste toujours un au moins.
- **Développeur** construit : modifie le code, déploie, agit sur les runs.
- **Lecteur** lit tout et ne change rien.

Pour inviter quelqu'un, choisissez un rôle et **Faire un lien**, puis donnez le lien à la personne
comme vous voulez : aucun e-mail n'est envoyé. Le lien n'est montré qu'une fois, ne sert qu'une fois
et prend fin après 7 jours. La personne l'ouvre, donne un nom, une adresse e-mail et un mot de passe,
et se retrouve connectée. **Liens en attente** liste les liens qui attendent, et chacun peut être
révoqué. **Retirer** déconnecte une personne tout de suite et ferme son compte ; ce qu'elle a fait
dans les projets reste.

## Ce qui tourne dans le conteneur

| Processus           | Utilisateur | Rôle                                                              |
| ------------------- | ----------- | ----------------------------------------------------------------- |
| Caddy               | `caddy`     | Le site, et `/api` ; le seul joignable de l'extérieur             |
| API                 | `nocode`    | Les projets ; la seule à lire les secrets de l'outil              |
| Serveur d'exécution | root        | Dépôts, vérifications et Dev, chacun sous l'utilisateur du projet |
| PostgreSQL          | `postgres`  | La base de l'outil, et une par projet pour Dev                    |
| Valkey              | `valkey`    | Réveille les workflows de Dev                                     |

## Mettre à jour

La nouvelle version migre la base à son démarrage, et ne peut pas revenir en arrière. Copiez d'abord
la base :

```bash
docker exec -u postgres nocode pg_dump -Fc nocode > before.dump
git pull
docker build -t nocode .
docker rm -f nocode
```

Puis lancez le même `docker run` qu'au début. Le volume `nocode-data` garde tout.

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
