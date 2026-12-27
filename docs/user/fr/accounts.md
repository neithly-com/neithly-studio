# Comptes et connexion

Chacun se connecte avec son compte.

## Créer le premier compte

Ouvrez l'outil : il demande le premier compte, qui en est l'administrateur. Donnez un nom, une adresse e-mail et un mot de passe. Créez ensuite [votre premier projet](first-project.md).

> Tant que ce compte n'existe pas, l'outil ne répond à rien d'autre, mais quiconque atteint son adresse peut le créer. Créez-le dès que l'outil tourne.

## Inviter des personnes

Un administrateur ouvre **Administration** dans la barre latérale : son onglet **Personnes** les liste, son onglet **Activité** montre les connexions et les changements sensibles de tous les comptes.

| Rôle               | Voit                                   | Peut                                                                     |
| ------------------ | -------------------------------------- | ------------------------------------------------------------------------ |
| **Administrateur** | Tous les projets                       | Créer des projets et gérer les personnes. Il en reste toujours un        |
| **Développeur**    | Les projets qu'un administrateur donne | Modifier le code, déployer et agir sur les runs                          |
| **Lecteur**        | Les projets qu'un administrateur donne | Lire seulement. Les données d'une colonne privée ne lui sont pas données |

Seul un administrateur peut :

- créer ou supprimer un projet ;
- importer, mettre à jour ou désinstaller une extension (tous les projets de l'outil la reçoivent) ;
- changer ce que lit la Production : ses adresses, sa clé d'administration, ses applications connectées, et retirer une application qu'elle déploie ;
- retirer la protection d'un environnement, ou changer la branche qu'elle protège.

**Inviter quelqu'un** : prenez un rôle et cochez les projets, puis **Créer le lien**.

![La fenêtre qui invite quelqu'un](../images/fr/accounts-invite.webp)

| Le lien          | Règle                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| L'envoyer        | Vous le donnez à la personne : aucun e-mail n'est envoyé                                          |
| Sa durée         | Il ne sert qu'une fois, et prend fin après 7 jours                                                |
| Ce qu'il montre  | Qui invite, et dans quels projets (deux noms puis « et 8 autres projets » au-delà de trois)       |
| Liens en attente | **Invitations en attente** les liste : recopiez-en un, ou révoquez-le (un lien révoqué est perdu) |

Le crayon d'une personne change son rôle et ses projets. Le **…** de sa ligne fait le reste :

| Action                                   | Effet                                                                                                                                                          |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Réinitialiser le mot de passe**        | Fait un lien qui ne sert qu'une fois, pendant une heure. **Arrêter le mot de passe actuel** déconnecte aussi la personne partout, tout de suite                |
| **Désactiver le compte**                 | Déconnecte la personne ; ni mot de passe, ni clé d'accès, ni clé d'API, ni GitHub jusqu'à ce que vous le **Réactiviez**. Rien de ce qu'elle a fait n'est perdu |
| **Transmettre le rôle d'administrateur** | Elle devient administrateur et vous devenez développeur. Vous gardez tous les projets                                                                          |
| **Retirer de l'outil**                   | Déconnecte la personne et ferme le compte. Ce qu'elle a fait dans les projets reste                                                                            |

L'onglet **Activité** liste les connexions et changements sensibles de tous les comptes, gardés 180 jours, une ligne chacun. Cherchez par personne, adresse, événement ou navigateur ; filtrez par événement, personne, auteur et période avec les pastilles ; cliquez sur un en-tête (Quand, Personne, Événement, Fait par) pour trier. La recherche, les filtres et le tri portent sur tout le journal, pas seulement sur la page affichée, et le compteur dit combien de lignes correspondent. La requête reste dans l'adresse : un lien ou Retour retrouve la même vue. Elle garde aussi chaque action d'une extension sur une personne d'une application, sauf en Local : laquelle, pour qui et où, jamais le lien qu'elle a donné. Elle note aussi chaque lien d'invitation créé ou révoqué, chaque compte créé avec un lien et chaque clé d'API créée ou supprimée, par son nom et jamais par son texte : un lien ou une clé ouvre l'outil sans mot de passe.

Un mot de passe fait 8 caractères au moins, n'est pas de ceux que tout le monde essaie (`password123`, `12345678`…) et n'est pas fait du nom ou de l'adresse e-mail de la personne.

Après la mise à jour d'une version où chacun voyait tous les projets, les développeurs et les lecteurs n'en voient aucun tant qu'un administrateur ne leur a pas donné les leurs : l'onglet **Personnes** d'**Administration** les marque **Aucun projet**. Un lien fait avant cette mise à jour fonctionne toujours, mais ne peut plus être affiché.

### Quand le seul administrateur a perdu son mot de passe

La personne qui gère le serveur fait le lien là-bas :

```bash
docker exec neithly-studio node /app/supervisor/src/reset-password.ts vous@exemple.com
```

La commande affiche un lien qui ne sert qu'une fois, pendant une heure. Le mot de passe reste le même tant que le lien n'a pas servi, et **Activité** note qu'un lien a été fait. Sans nom de domaine (`SITE_ADDRESS`), mettez l'adresse à laquelle vous ouvrez l'outil à la place de celle entre `<` et `>`.

## Se connecter avec une clé d'accès

Facultatif, et éteint par défaut : la console ne montre rien des clés d'accès tant que vous n'avez pas mis `PASSKEYS=on` et redémarré l'outil. Faites alors une clé dans **Compte**, **Clés d'accès**. Avant de mettre à jour, si des personnes se connectent avec une clé d'accès, mettez `PASSKEYS=on` ; si un compte n'avait qu'une clé et que vous laissez le réglage éteint, faites-lui un lien avec la commande de [Quand le seul administrateur a perdu son mot de passe](accounts.md#quand-le-seul-administrateur-a-perdu-son-mot-de-passe). Elle ne sert qu'à l'adresse de l'outil où elle a été faite, en HTTPS (ou sur localhost) : si l'outil change de nom, connectez-vous avec votre mot de passe et refaites vos clés.

## Se connecter avec GitHub

Facultatif. Pour l'activer :

1. Dans GitHub, **Settings → Developer settings → OAuth Apps → New OAuth App**. Donnez le nom que vous voulez, votre site comme page d'accueil et, comme URL de rappel d'autorisation, l'adresse de l'outil suivie de `/api/session/github/callback` (par exemple `https://outil.exemple.com/api/session/github/callback`).
2. Donnez à l'outil l'identifiant client et un secret client, sous les noms `GITHUB_CLIENT_ID` et `GITHUB_CLIENT_SECRET`, puis redémarrez-le.

L'écran de connexion propose alors **Se connecter avec GitHub**.

| Cas                        | Ce qui se passe                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Vous avez déjà un compte   | Ouvrez **Compte**, **GitHub**, et choisissez **Relier GitHub**                                               |
| Vous avez une invitation   | **Rejoindre avec GitHub** fait le compte à partir de votre nom et de votre e-mail vérifié, sans mot de passe |
| Un compte GitHub non relié | Il ne connecte rien                                                                                          |
| Détacher GitHub            | Un compte fait avec GitHub n'a pas de mot de passe : définissez d'abord un mot de passe                      |
