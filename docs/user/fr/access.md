# Qui peut appeler une route

Chaque workflow HTTP dit qui peut l'appeler, dans **Accès** : dans la fenêtre d'un nouveau workflow, puis dans son onglet **Réglages**.

| Accès                    | Qui peut appeler                                                        |
| ------------------------ | ----------------------------------------------------------------------- |
| **Protégée par la clé**  | Un programme qui envoie la clé de l'API, dans `x-api-key`               |
| **Utilisateur connecté** | Une personne connectée à votre application, ou certains rôles seulement |
| **Publique**             | Quiconque connaît l'adresse                                             |

![Le réglage Accès d'une route](../images/fr/access-setting.webp)

La clé est l'`API_KEY` de l'application : [qui la donne](code-reference.md#qui-peut-appeler-une-route).

## Un utilisateur connecté

La personne se connecte avec un module de l'application, comme Basic Auth. Sans lui, la route refuse tout le monde : les réglages disent **Aucune méthode de connexion**, et **Ajouter** ouvre les extensions qui en apportent une.

La première route qui demande un utilisateur connecté ajoute, en brouillon, la table `auth_users`, la liste des rôles et la garde. Commitez-les avec le workflow : l'outil écrit la migration.

Les valeurs d'un nœud proposent alors `currentUser.id`, `currentUser.name` et `currentUser.role`. Le nom et le rôle peuvent être vides.

- Une personne qui n'est pas connectée reçoit un 401.
- Un workflow lancé par un événement, ou par un autre workflow, n'a pas d'utilisateur connecté : donnez-lui l'id de la personne dans son entrée.
- Le code qui écrit dans `auth_users` est signalé comme une erreur : personne ne doit pouvoir se donner un rôle.

> Si **Accès** ne propose pas l'utilisateur connecté, le projet est plus ancien : commencez par [mettre à jour le code de l'outil](branches.md#mettre-à-jour-le-code-de-loutil).

## Les rôles

**Rôles**, à côté d'**Accès**, dit quels rôles la route accepte. Tapez un nouveau rôle pour le créer. Avec **Tous**, toute personne connectée peut appeler ; sinon, une personne qui a un autre rôle, ou aucun, reçoit un 403.

Avec l’extension Permissions installée, les rôles sont ceux de son fichier de règles, avec un arbre : un rôle ne donne et ne retire que les rôles placés sous lui, et celui que vous tapez est ajouté au fichier sous Admin. Une personne a un seul rôle au plus. Une personne sans rôle a le rôle par défaut de Permissions (User au départ, jamais Admin) dès qu’elle est installée : une route qui demande ce rôle est donc ouverte aux gens qui n’en avaient pas, et le contrôle du projet dit lesquelles. Une personne dont le rôle n’est plus dans le fichier n’a aucun rôle, et rien ne s’ouvre pour elle. Quand la méthode de connexion laisse n’importe qui s’inscrire, **Tous** est ouvert à tous ces comptes : donnez des rôles à une route réservée à vos utilisateurs.

## L'essayer dans le mode test

Une route qui demande un utilisateur connecté a un champ **En tant que** : choisissez une personne qui s'est déjà connectée à cet environnement, parmi les 100 dernières. Aucun mot de passe n'est demandé. Avec **Personne**, la route refuse la requête.

## Donner un rôle, ou bloquer une personne

Quand une extension travaille sur [une table de votre projet](reference/extensions.md#tables-du-projet), comme vos clients, les personnes sont les lignes de cette table : une personne sans ligne est refusée, **Modifier l'accès** bloque avec la colonne que vous avez associée, et les rôles viennent de l'extension Permissions. La suite de cette section concerne `auth_users`.

Une personne a une ligne dans `auth_users` dès son premier appel. Ouvrez-la dans la page [Base de données](runs.md#la-base-de-données) de l'environnement :

- en Local et en Dev, changez la ligne ;
- là où les lignes sont en lecture seule, comme dans un environnement protégé, un administrateur de l'outil choisit **Modifier l'accès**, puis tape le nom de l'environnement. L'onglet **Activité** d'**Administration** garde qui l'a fait.

Un rôle retiré, ou une personne bloquée, compte dès son prochain appel.

> Bloquez quelqu'un plutôt que de supprimer sa ligne : une ligne supprimée revient à son prochain appel, sans le blocage.

### Ce que les extensions savent d'une personne

La ligne d'une personne a un troisième onglet à côté de **Formulaire** et **JSON** : **Extensions**. Chaque extension qui sait quelque chose d'elle y a une carte, avec quelques mots comme « Mot de passe choisi » ou « Rôle : Client », et ses actions, comme créer un lien d'accès.

Une action demande d'abord de confirmer, sous ce qu'elle permet et ce qui reste, écrits par son auteur. Ce qu'elle donne à copier s'affiche une seule fois : copiez-le avant de fermer la ligne.

| Où vous êtes                               | Qui peut lancer une action                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Local                                      | Vous, sur votre machine. Un Local protégé n'en lance aucune                                 |
| Un environnement qui n'est pas protégé     | Toute personne qui peut changer le projet                                                   |
| Un environnement protégé, comme Production | Un administrateur de l'outil seulement, qui tape son nom ; les autres lisent à qui demander |

Hors de Local, l'onglet **Activité** d'**Administration** garde qui l'a lancée, pour qui et quand, jamais ce qu'elle a donné à copier.
