# Comptes et connexion

Chacun se connecte avec son compte. Cette page crée le premier, invite des personnes et ajoute d'autres façons de se connecter.

## Créer le premier compte

Ouvrez l'outil : il demande le premier compte, qui en est l'administrateur. Donnez un nom, une adresse e-mail et
un mot de passe de 8 caractères au moins. Dès lors, chacun se connecte, et **Se déconnecter** est dans le
menu de votre nom, en bas de la barre latérale. Créez alors [votre premier projet](first-project.md).

Tant que ce compte n'existe pas, quiconque atteint l'adresse de l'outil peut le créer : créez-le dès
que l'outil tourne, et après la mise à jour d'un outil qui n'avait pas encore de comptes.

## Inviter des personnes

Un administrateur ouvre **Personnes** dans la barre latérale. Chaque personne a un rôle :

- **Administrateur** voit tous les projets, en crée et gère les personnes. Il en reste toujours un au moins qui peut se connecter.
- **Développeur** modifie le code, déploie et agit sur les runs de ses projets.
- **Lecteur** lit ses projets et ne change rien : les pages montrent tout ce qu'elles contiennent, avec la
  mention **Lecture seule** en haut, sans les boutons qui écrivent. Les données d'une colonne privée ne lui sont
  pas données.

Un développeur ou un lecteur ne voit que les projets qu'un administrateur lui donne : les autres ne sont nulle
part dans sa console. Seul un administrateur crée un projet, et seul un administrateur importe, met à jour ou
désinstalle une extension : tous les projets de l'outil la reçoivent.

Trois choses sont réservées aux administrateurs : supprimer un projet ; ce que lit la Production (ses
adresses, sa clé d'administration, les applications connectées, et le retrait d'une application
qu'elle déploie) ; et la protection d'un environnement, qu'on la retire ou qu'on change la branche
qu'elle protège.

Pour inviter quelqu'un, choisissez **Inviter quelqu'un**, prenez un rôle et cochez les projets, puis
**Créer le lien** et donnez-le à la personne comme vous voulez : aucun e-mail n'est envoyé. Le lien ne
sert qu'une fois et prend fin après 7 jours. La page du lien dit qui invite et dans quels projets (son nom s'il n'y en a qu'un, deux noms puis « et 8 autres projets » au-delà de trois). La personne donne un nom, une adresse e-mail et
un mot de passe, et se retrouve connectée, avec ses projets. **Invitations en attente** liste les liens
qui n'ont pas servi, avec leur rôle, leurs projets, qui les a faits et quand : copiez-y un lien de
nouveau, ou révoquez-le : une question vient d'abord, car un lien révoqué ne se rend pas.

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
  passe, clé d'accès, clé d'API ou GitHub (là où l'outil le propose), jusqu'à ce que vous le **Réactiviez**. Rien de ce qu'elle a
  fait n'est perdu.
- **Transmettre le rôle d'administrateur** : elle devient administrateur et vous devenez développeur, en un seul geste.
  Vous gardez tous les projets.
- **Retirer de l'outil** : la personne est déconnectée tout de suite et son compte est fermé ; ce
  qu'elle a fait dans les projets reste.

**Activité**, en bas de la page, liste les connexions et changements sensibles de tous les comptes (mot de passe, adresse,
rôle, projets, clés d'accès, GitHub là où il est proposé, appareils déconnectés), gardés 180 jours.

Un nouveau mot de passe fait 8 caractères au moins, n'est pas de ceux que tout le monde essaie
(`password123`, `12345678`…) et n'est pas fait du nom ou de l'adresse e-mail de la personne.

### Quand le seul administrateur a perdu son mot de passe

Personne d'autre ne peut faire son lien depuis **Personnes**. La personne qui gère le serveur le fait
là-bas :

```bash
docker exec neithly-studio node /app/supervisor/src/reset-password.ts vous@exemple.com
```

La commande affiche un lien qui ne sert qu'une fois, pendant une heure. Le mot de passe reste le même
tant que le lien n'a pas servi, et **Activité** note qu'un lien a été fait. Sans nom de domaine
(`SITE_ADDRESS`), mettez l'adresse à laquelle vous ouvrez l'outil à la place de celle entre `<` et `>`.

## Se connecter avec une clé d'accès

Dans **Compte**, **Clés d'accès** liste les clés d'accès de votre compte. Donnez un nom à l'une
(l'appareil, par exemple) et choisissez **Faire une clé d'accès** : le navigateur demande votre
empreinte, votre visage, un code ou votre gestionnaire de mots de passe. Sur l'écran de connexion,
**Se connecter avec une clé d'accès** vous connecte ensuite sans mot de passe à taper. Une clé d'accès
ne sert qu'à l'adresse de l'outil où elle a été faite, en HTTPS (ou sur localhost) : si l'outil change
de nom, refaites vos clés d'accès, et connectez-vous en attendant avec votre mot de passe.

## Se connecter avec GitHub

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
