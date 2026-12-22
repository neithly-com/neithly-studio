# Comptes et connexion

Chacun se connecte avec son compte. Cette page crée le premier, invite des personnes et ajoute d'autres façons de se connecter.

## Créer le premier compte

Ouvrez l'outil : il demande le premier compte, qui en est l'admin. Donnez un nom, une adresse e-mail et
un mot de passe de 8 caractères au moins. Dès lors, chacun se connecte, et **Se déconnecter** est en bas
de la barre latérale. Créez alors [votre premier projet](first-project.md).

Tant que ce compte n'existe pas, quiconque atteint l'adresse de l'outil peut le créer : créez-le dès
que l'outil tourne, et après la mise à jour d'un outil qui n'avait pas encore de comptes.

## Inviter des personnes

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

Autres choses qu'un admin fait à une personne, dans **Personnes** :

- **Réinitialiser le mot de passe** : fait un lien pour quelqu'un qui a oublié le sien. Il ne sert qu'une
  fois et prend fin au bout d'une heure. Cocher **Arrêter le mot de passe actuel** déconnecte aussi la
  personne partout, tout de suite, pour un compte qui pourrait être en d'autres mains. Aucun e-mail
  n'est envoyé : donnez le lien comme vous voulez, il n'est montré qu'une fois.
- **Désactiver** : la personne est déconnectée tout de suite et ne peut plus se connecter, ni par mot de
  passe, clé d'accès, GitHub ou clé d'API, jusqu'à ce que vous la **Réactiviez**. Rien de ce qu'elle a
  fait n'est perdu. Vous ne pouvez pas vous désactiver vous-même, ni le dernier admin.
- **Passer le rôle d'admin** : elle devient admin et vous devenez développeur, en un seul geste.
- **Activité** : les connexions et changements sensibles de tous les comptes (mot de passe, adresse,
  rôle, clés d'accès, GitHub, appareils déconnectés), gardés 180 jours.

Un nouveau mot de passe fait 8 caractères au moins, n'est pas de ceux que tout le monde essaie
(`password123`, `12345678`…) et n'est pas fait du nom ou de l'adresse e-mail de la personne.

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
