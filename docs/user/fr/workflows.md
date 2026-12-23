# Workflows

Un workflow est une suite d'étapes qui survit aux échecs et sait attendre.

Un workflow est lancé par une **requête HTTP**, par un **événement**, ou **à heure fixe**.

|                         | Requête HTTP                | Événement                            | Planifié                             |
| ----------------------- | --------------------------- | ------------------------------------ | ------------------------------------ |
| Qui attend              | L'appelant, pour la réponse | Personne                             | Personne                             |
| Enregistré comme un run | Non                         | Oui, étape par étape                 | Oui, étape par étape                 |
| Après un plantage       | La requête échoue           | Le run reprend là où il s'est arrêté | Le run reprend là où il s'est arrêté |
| Sommeil, attente        | Pas disponibles             | Disponibles                          | Disponibles                          |

Un workflow planifié se crée avec le déclencheur **Planifié** : choisissez à quelle fréquence il
part (toutes les quelques minutes, chaque heure, jour, semaine ou mois, ou une expression cron de
cinq champs) et le fuseau horaire. La fenêtre montre ses prochains départs. Il ne reçoit aucune
entrée et n'a pas de route. Les heures manquées pendant que l'application était arrêtée donnent un
seul run, et non un par heure manquée.

Pour un long travail lancé par une requête, laissez la requête émettre un événement, et répondez
aussitôt.

Un workflow qui s'exécute dans la requête ne laisse pas de run : la page Workflows compte donc ses
appels. Ses barres les montrent par heure, avec les échecs, à partir d'une API de révision 22. La page
d'un tel workflow les dessine aussi, en plus grand, avec ses appels et ses échecs des dernières
24 heures. Son onglet **Runs** liste ses derniers appels refusés ou échoués, avec leur cause
([Appels de routes](runs.md#route-calls)).

La page d'un workflow montre ses étapes telles que la branche de l'environnement les a, en lecture
seule : en organigramme, en pile, ou en **Code**, coloré et numéroté. **Ouvrir dans l'éditeur** le
modifie.

## Les nœuds

| Nœud                                                          | Ce qu'il fait                                                                                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Étape de code**                                             | Fait tourner votre code, et enregistre son résultat                                                                                                                                                          |
| **Appel HTTP**                                                | Appelle un autre service                                                                                                                                                                                     |
| Étapes de base de données                                     | Lisent, insèrent (ou mettent à jour la ligne déjà là : on choisit la colonne qui la retrouve et les colonnes à mettre à jour), modifient ou suppriment des lignes                                            |
| **Fonction**                                                  | Utilise une fonction partagée par plusieurs workflows                                                                                                                                                        |
| Nœuds **Extensions**                                          | Lancent un nœud d'un module ajouté au projet, rangés par catégorie                                                                                                                                           |
| **Si**, **Selon**, **Pour chaque**, **Tant que**, **Répéter** | Choisir et boucler ; **Selon** va au cas qui correspond à une valeur (son tiroir ajoute, renomme et retire les cas), **Tant que** répète tant qu'une condition est vraie (elle commence fausse : changez-la) |
| **Dormir**                                                    | Met le run en pause, des minutes ou des mois, sans occuper de processus                                                                                                                                      |
| **Attendre**                                                  | Attend un événement, pendant un temps limité ; son tiroir choisit l'événement parmi ceux de l'application                                                                                                    |
| **Émettre**                                                   | Émet un événement, que son tiroir peut changer pour un autre                                                                                                                                                 |
| **Lancer un workflow**                                        | Démarre un autre workflow de l'application, sans attendre sa fin                                                                                                                                             |
| **Essayer**, **Échouer**, **Rendre**                          | Gérer un échec, refuser, ou finir avec une valeur (ajouté depuis le menu « + », groupe Fin ; le tiroir d'un Rendre est un formulaire : un champ par entrée de ce qu'il rend)                                 |
| **Transaction**                                               | Un bloc d'étapes qui écrivent dans la base : toutes leurs écritures sont gardées, ou aucune                                                                                                                  |
| **Attendre son tour**                                         | Dans une Transaction : une seule demande à la fois pour la même valeur, les autres passent ; relâché à la fin du bloc                                                                                        |
| **Groupe**, **Défaire**                                       | Défaire les étapes faites d'un groupe, ou de tout le run                                                                                                                                                     |

Une étape de code qui fait plusieurs choses les liste sous sa carte, dans l'ordre de son code : ses
requêtes, ses appels, ses émissions et ses refus, chacun en ligne rouge (« Si `input.endDate <
input.startDate` · Échouer 400 » ; le message s'affiche quand le pointeur reste sur la ligne). Un refus
levé avec `WorkflowError` ou avec une exception de Nest (`BadRequestException`, `NotFoundException`,
`ConflictException`…) est lu de la même façon, ainsi que celui écrit directement dans le `run` du
workflow. Ce que la console ne reconnaît pas reste une ligne « Code ».

Supprimer une étape ne demande rien : un message avec **Annuler** reste 8 secondes et la remet.

L'éditeur signale un nœud avant toute exécution, et dit pourquoi au survol de la marque : la lecture
d'une ligne sans condition, une boucle dont la condition est toujours vraie ou que rien dans la boucle
ne change, et un appel HTTP sans adresse. Un run qui tourne quand même est coupé à 10 000 étapes.

### Appeler un service

Le tiroir d'un **Appel HTTP** a deux modes. **Application du projet** choisit l'**Application**
qu'il joint, puis une **Route** parmi celles que répondent les workflows de cette application : la
route donne la méthode, et une route à paramètre (`/invoices/:id`) en demande la valeur. Une
application dont les routes ne sont pas lues, ou **Écrire un autre chemin…**, demande la méthode et le
**Chemin**. L'adresse est lue dans la variable `APP_URL_<SLUG>`, que l'outil donne à Dev et que vous
réglez là où vous hébergez Staging et Production. Une route supprimée ou changée depuis l'écriture de
l'appel s'affiche telle qu'elle est écrite, sans avertissement : l'appel échoue en 404 à l'exécution.
**Adresse externe** prend n'importe quelle adresse et une méthode, et ne vérifie rien. Une route de
l'autre application réservée aux applications demande aussi leur secret, ajouté dans le code
(`appsHeaders()`). **Nouvel essai** dit combien de fois l'appel est fait : seulement si le serveur est
en panne ou ne répond pas, jamais sur une erreur 404 ou 422.

### Lancer un autre workflow

**Lancer un workflow** démarre n'importe quel autre workflow de l'application, quelle que soit la
façon dont celui-ci démarre (un événement, une route, à la main). Son tiroir propose la liste des
workflows et donne, champ par champ, l'entrée que ce workflow demande. Le run lancé est un run à
part : celui-ci ne l'attend pas, et son échec ne fait pas échouer celui-ci. Un workflow qui
reviendrait à celui-ci n'est pas proposé.

Un nœud de lecture en base porte le nom de sa table (`order`, `orderList`), et ce qu’il lit est
proposé avec les colonnes de cette table. **Pour chaque** demande la liste à parcourir. Une condition
sur une ligne qui peut manquer est signalée : son tiroir ajoute l’échec pour ce cas. La fin du
workflow d’une route dit quand rien n’est renvoyé à l’appelant, et rend le dernier résultat en un clic.

### Tout écrire, ou rien

**Transaction** est un bloc, comme **Essayer** : ajoutez-le, puis ajoutez-y des étapes. Si l'une
échoue, rien de ce que le bloc a écrit ou émis n'est gardé, et l'échec remonte au workflow, ou à
l'**Essayer** qui entoure le bloc. Pour valider une facture et clore son chantier ensemble, mettez-y les
deux étapes.

- La base attend pendant que le bloc tourne. Il ne contient donc ni **Dormir**, ni **Attendre**, ni
  **Lancer un workflow**, ni autre transaction : le menu ne les y propose pas, et l'éditeur signale celui
  qui est écrit dans le code. Pour démarrer quelque chose une fois les écritures gardées, faites
  **Émettre** un événement par le bloc.
- Un appel HTTP y est signalé, y compris celui d'une étape d'une fonction ou d'un nœud d'extension :
  défaire le bloc ne défait pas l'appel. Faites-le avant ou après.
- Il ne contient pas non plus de **Défaire** : une étape qui échoue défait déjà tout le bloc.
- Une étape y est essayée une seule fois, quel que soit son nombre d'essais.
- Dans le code, n'y changez pas une variable déclarée dehors : un run qui reprend après l'échec du bloc
  n'aurait pas sa valeur. L'éditeur le signale ; rendez plutôt la valeur par le bloc.

Une étape écrite avec `transactional: true` marche comme avant.

## Les règles qui comptent

1. **Mettez chaque effet dans une étape.** Après un plantage, le code hors des étapes tourne à
   nouveau. Lire l'horloge, tirer un nombre au hasard et appeler un service vont dans une étape.
   L'éditeur les signale dans `run`, y compris quand c'est une fonction du fichier, ou d'un fichier
   importé, qui le fait.
2. **Une étape peut tourner deux fois.** Si le processus s'arrête après l'effet et avant
   l'enregistrement, l'étape recommence. Donnez au service la clé d'idempotence de l'étape
   (`stepInfo().idempotencyKey`), ou rendez l'étape transactionnelle quand elle n'écrit que dans
   votre base.
3. **Choisissez quoi faire en cas d'échec.** Une étape a un nombre d'essais et un délai qui double à
   chaque fois. Après le dernier, l'échec remonte au workflow, sauf si l'étape dit de continuer.
4. **Deux demandes en même temps.** Un double clic, un client qui réessaie ou deux personnes peuvent
   lancer le même workflow ensemble. Un client qui envoie le même en-tête `Idempotency-Key` avec une
   demande reçoit la réponse de la première et ne relance rien. Si le serveur s’arrête au milieu de la
   première, la demande suivante avec sa clé relance le workflow : ce qu’un bloc **Transaction** a
   écrit n’est jamais écrit deux fois (la demande est refusée en 409 si le bloc avait déjà gardé ses
   écritures ; de même quand elle échoue après que le bloc les a gardées), mais **en dehors d’une Transaction, ce qui était déjà fait peut l’être deux fois**. Pour deux personnes qui changent la
   même ligne, rendez l'écriture conditionnelle (modifier la ligne seulement si elle est encore comme
   le workflow l'a lue). Pour ajouter une ligne qui dépend d'un total, ou qui ne doit pas chevaucher une autre, comme la
   réservation d'un objet à des dates, mettez les étapes dans une **Transaction** et commencez-la par
   **Attendre son tour** sur ce que les demandes ont en commun (l'objet). Les demandes pour le même
   objet passent l'une après l'autre, les autres n'attendent pas ; après 10 secondes, une demande
   reçoit 409, qui veut dire « réessayez ». Le panneau Problèmes le propose en un clic
   (« Faire attendre la seconde »). Une ligne qui ne doit exister qu'une fois, comme un compte par e-mail,
   prend une colonne unique. Le panneau Problèmes vous prévient quand il reconnaît ce cas. Il cesse une fois que l'étape verrouille la
   ligne dont elle dépend (`select … for update`), la revérifie puis écrit, le tout dans une
   transaction.

## Changer une route

Dans l'onglet **Réglages** d'un workflow HTTP, **Route** donne sa **Méthode** et son **Chemin**. Les changer écrit ensemble, en brouillons, le workflow et le contrôleur de son module : changée d'un côté seulement, la route répondrait 404. Là où aucun contrôleur du projet ne la sert, la route est en lecture seule et la vue Code dit ce qu'il y a. L'**Accès** est [un réglage à part](access.md).

## Champs rendus

Un ajout, une mise à jour et une suppression proposent **Champs rendus** : les colonnes de la ligne que l'étape rend aux suivantes. Sans aucune, l'étape ne rend rien.

## Ce qu'une route refuse

Une route répond 400 à une entrée non valide, et à un corps avec un champ qu'elle ne prend pas : un
champ mal écrit n'est jamais perdu sans rien dire. Une route qui reçoit plus qu'elle ne lit, comme le
webhook d'un autre service, écrit son corps avec `z.looseObject` dans le code. Quand la base ne
répond pas, ou reste occupée par d'autres demandes après plusieurs essais, la route répond 503.

Une étape à plusieurs essais est retentée quand elle échoue. Un appel HTTP n’est retenté que si le
service est en panne ou ne répond pas à temps (un 5xx, une panne réseau, 408, 409, 425 ou 429) : tout
autre refus, comme un 404 ou un 422, aurait la même réponse.

## Ce qui arrête une boucle sans fin

Un run s’arrête, en échec, après **10 000 étapes** : une boucle dont la condition reste vraie finit
là. Une chaîne de **20** événements et lancements est la plus longue : un workflow qui émet
l’événement qui le lance, ou qui se lance lui-même, est arrêté là, et son run le dit. Ce qui était déjà écrit le reste, sauf pour le bloc
**Transaction** où la limite est atteinte. Un workflow qui a besoin de plus indique `maxSteps` ou
`maxEventChain` dans son code, dans `@Workflow`.

## Défaire

Une étape peut en avoir une autre qui la défait : rembourser pour débiter, annuler pour réserver.
Quand une étape suivante échoue, **Défaire** les appelle de la dernière à la première.

## Versions

Un run durable garde le code avec lequel il a commencé. Ajouter une étape à la fin ne dérange pas les
runs en cours. Retirer ou déplacer une étape, si : le workflow reçoit alors une nouvelle version.

L'outil s'en charge au commit : l'ancien code est gardé à côté du workflow, dans
`<workflow>.v<N>.workflow.ts`, pour les runs qui en ont encore besoin. Une fois qu'aucun
environnement n'en a plus, le panneau Problèmes propose de le retirer. **Aide › Versions** dans la
console en dit plus.

Vous n'avez pas besoin d'écrire le numéro vous-même. Si vous le faites, la fenêtre du commit dit
combien de runs utilisent encore l'ancienne version, et **Garder l'ancien code** l'écrit à côté du
workflow, dans le même commit. Sans lui, ces runs sont bloqués jusqu'à ce que vous restauriez ce
code.
