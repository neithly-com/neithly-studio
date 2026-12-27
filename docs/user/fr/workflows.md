# Workflows

Un workflow est une suite d'étapes qui survit aux échecs et sait attendre.

Un workflow est lancé par une **requête HTTP**, par un **événement**, ou **à heure fixe**.

|                         | Requête HTTP                | Événement                            | Planifié                             |
| ----------------------- | --------------------------- | ------------------------------------ | ------------------------------------ |
| Qui attend              | L'appelant, pour la réponse | Personne                             | Personne                             |
| Enregistré comme un run | Non                         | Oui, étape par étape                 | Oui, étape par étape                 |
| Après un plantage       | La requête échoue           | Le run reprend là où il s'est arrêté | Le run reprend là où il s'est arrêté |
| Sommeil, attente        | Pas disponibles             | Disponibles                          | Disponibles                          |

![La fenêtre d'un nouveau workflow](../images/fr/start-on-a-schedule-new-workflow.webp)

Un workflow planifié se crée avec le déclencheur **Planifié** : choisissez à quelle fréquence il
part (toutes les quelques minutes, chaque heure, jour, semaine ou mois, ou une expression cron de
cinq champs) et le fuseau horaire. La fenêtre montre ses prochains départs. Il ne reçoit aucune
entrée et n'a pas de route. Les heures manquées pendant que l'application était arrêtée donnent un
seul run, et non un par heure manquée.

Pour un long travail lancé par une requête, laissez la requête émettre un événement, et répondez
aussitôt.

Un workflow qui s'exécute dans la requête ne laisse pas de run : la page Workflows compte ses appels par heure, avec les échecs, et sa page liste les derniers appels refusés ou échoués ([Appels de routes](runs.md#appels-de-routes)).

## Les nœuds

| Nœud                                                          | Ce qu'il fait                                                                                                                                                     |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Étape de code**                                             | Fait tourner votre code, et enregistre son résultat                                                                                                               |
| **Appel HTTP**                                                | Appelle un autre service                                                                                                                                          |
| Étapes de base de données                                     | Lisent, insèrent (ou mettent à jour la ligne déjà là : on choisit la colonne qui la retrouve et les colonnes à mettre à jour), modifient ou suppriment des lignes |
| **Fonction**                                                  | Utilise une fonction partagée par plusieurs workflows                                                                                                             |
| Nœuds **Extensions**                                          | Lancent un nœud d'un module ajouté au projet, rangés par catégorie                                                                                                |
| **Si**, **Selon**, **Pour chaque**, **Tant que**, **Répéter** | Choisir et boucler ; **Selon** va au cas qui correspond à une valeur, **Tant que** répète tant qu'une condition est vraie (elle commence fausse : changez-la)     |
| **Dormir**                                                    | Met le run en pause, des minutes ou des mois, sans occuper de processus                                                                                           |
| **Attendre**                                                  | Attend un événement, pendant un temps limité                                                                                                                      |
| **Émettre**                                                   | Émet un événement                                                                                                                                                 |
| **Lancer un workflow**                                        | Démarre un autre workflow de l'application, sans attendre sa fin                                                                                                  |
| **Essayer**, **Échouer**, **Rendre**                          | Gérer un échec, refuser, ou finir avec une valeur                                                                                                                 |
| **Transaction**                                               | Un bloc d'étapes qui écrivent dans la base : toutes leurs écritures sont gardées, ou aucune                                                                       |
| **Attendre son tour**                                         | Dans une Transaction : une seule demande à la fois pour la même valeur, les autres passent ; relâché à la fin du bloc                                             |
| **Groupe**, **Défaire**                                       | Défaire les étapes faites d'un groupe, ou de tout le run                                                                                                          |

![La liste des éléments à ajouter à un workflow](../images/fr/workflows-add-node.webp)

Une étape de code qui fait plusieurs choses les liste sous sa carte, dans l'ordre de son code : ses
requêtes, ses appels, ses émissions et ses refus, chacun en ligne rouge (« Si `input.endDate <
input.startDate` · Échouer 400 » ; le message s'affiche quand le pointeur reste sur la ligne). Un refus
levé avec `WorkflowError` ou avec une exception de Nest (`BadRequestException`, `NotFoundException`,
`ConflictException`…) est lu de la même façon, ainsi que celui écrit directement dans le `run` du
workflow. Ce que la console ne reconnaît pas reste une ligne « Code ».

L'éditeur signale un nœud avant toute exécution, et dit pourquoi au survol de la marque : la lecture
d'une ligne sans condition, une boucle dont la condition est toujours vraie ou que rien dans la boucle
ne change, et un appel HTTP sans adresse. Un run qui tourne quand même est coupé à 10 000 étapes.

### Appeler un service

Le tiroir d'un **Appel HTTP** a deux modes.

| Mode                      | Vous donnez                                                                                                                                                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Application du projet** | L'**Application**, puis une **Route** parmi celles de ses workflows : elle donne la méthode, et demande la valeur d'un paramètre (`/invoices/:id`). Sans la liste, ou avec **Écrire un autre chemin…**, la méthode et le **Chemin** |
| **Adresse externe**       | N'importe quelle adresse et une méthode. Rien n'est vérifié                                                                                                                                                                         |

| À savoir                          | Règle                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Adresse d'une application         | La variable `APP_URL_<SLUG>` : l'outil la donne à Dev, vous la réglez là où vous hébergez Staging et Production |
| Route supprimée ou changée depuis | L'appel s'affiche tel qu'il est écrit, sans avertissement, et échoue en 404 à l'exécution                       |
| Route réservée aux applications   | Ajoutez leur secret dans le code (`appsHeaders()`)                                                              |
| **Nouvel essai**                  | Seulement quand le serveur est en panne ou ne répond pas, jamais sur une erreur 404 ou 422                      |

### Lancer un autre workflow

**Lancer un workflow** démarre n'importe quel autre workflow de l'application, quelle que soit la
façon dont celui-ci démarre (un événement, une route, à la main). Le run lancé est un run à
part : celui-ci ne l'attend pas, et son échec ne fait pas échouer celui-ci. Un workflow qui
reviendrait à celui-ci n'est pas proposé.

### Tout écrire, ou rien

**Transaction** est un bloc, comme **Essayer**. Si une de ses étapes échoue, rien de ce que le bloc a écrit ou émis n'est gardé, et l'échec remonte au workflow, ou à l'**Essayer** qui l'entoure. Pour valider une facture et clore son chantier ensemble, mettez-y les deux étapes.

| Dans une Transaction                                                | Règle                                                                                                                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dormir**, **Attendre**, **Lancer un workflow**, autre transaction | Interdits : la base attend pendant que le bloc tourne. Pour démarrer quelque chose une fois les écritures gardées, **Émettre** un événement |
| Appel HTTP                                                          | Signalé : défaire le bloc ne défait pas l'appel. Faites-le avant ou après                                                                   |
| **Défaire**                                                         | Interdit : une étape qui échoue défait déjà le bloc                                                                                         |
| Essais                                                              | Une étape est essayée une seule fois, quel que soit son nombre d'essais                                                                     |
| Variables déclarées dehors (dans le code)                           | Ne les changez pas : un run repris n'aurait pas la valeur. Rendez-la par le bloc                                                            |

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
4. **Deux demandes en même temps.** Un double clic, un nouvel envoi ou deux personnes peuvent lancer le même workflow ensemble.
5. **Une étape à la fois.** Le moteur fait les étapes l'une après l'autre, chacune avec `await`. L'éditeur refuse `Promise.all([a(), b()])` et un appel sans `await` : écrivez `await a(); await b();`. Il montre aussi en un seul bloc **Code** ce qu'il ne sait pas lire en blocs, comme des étapes appelées depuis une méthode privée de la classe ou dans un ternaire (`x ? await a() : await b()`) : elles s'exécutent, mais le schéma et l'aperçu des effets les laissent de côté, et le panneau Problèmes le signale (la méthode et la ligne de son étape). Utilisez un bloc **Si**, ou appelez les étapes depuis `run` lui-même, pour les voir.

| Cas                                                        | Que faire                                                                                                                                                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La même demande envoyée deux fois                          | Le client envoie le même en-tête `Idempotency-Key` : il reçoit la première réponse, et rien ne repart                                                                                                                       |
| Le serveur s'arrête pendant la première                    | La demande suivante avec sa clé relance le workflow. Ce qu'une **Transaction** a écrit n'est jamais écrit deux fois (409 si le bloc avait déjà gardé ses écritures) ; ce qui a été fait **en dehors** peut l'être deux fois |
| Deux personnes changent la même ligne                      | Modifiez la ligne seulement si elle est encore comme le workflow l'a lue                                                                                                                                                    |
| Une ligne qui dépend d'un total, ou ne doit pas chevaucher | Une **Transaction** qui commence par **Attendre son tour** sur ce que les demandes ont en commun (l'objet). Les autres n'attendent pas ; après 10 secondes, 409 veut dire « réessayez »                                     |
| Une ligne qui n'existe qu'une fois (un compte par e-mail)  | Une colonne unique                                                                                                                                                                                                          |

Le panneau Problèmes vous prévient quand il reconnaît un tel cas, et propose la correction (« Faire attendre la seconde »). Il dit chaque problème dans le même ordre : ce qui se passe, pourquoi, quoi faire, le détail en dernier. Deux autres ont un bouton sous leur texte : une étape dont l'écriture serait refaite deux fois après un redémarrage (« Mettre l'étape dans une Transaction ») et une route dont une autre prend les requêtes (« Mettre la route avant »). Quand une colonne qu'une ancienne version utilise encore a disparu, le panneau dit combien d'exécutions sont en cours dessus, ou qu'aucune ne l'est, une fois que chaque environnement où la version tourne a répondu ; avant, il ne donne aucun nombre. Il cesse une fois que l'étape verrouille la ligne (`select … for update`), la revérifie puis écrit, le tout dans une transaction. Quand la requête porte deux valeurs qui désignent chacune une ligne de la table écrite (un élève et un cours, pour les inscriptions d'un cours), le panneau garde l'avertissement mais ne propose pas le bouton : c'est à vous de dire laquelle les requêtes ont en commun. Ajoutez vous-même **Attendre son tour** dans un bloc **Transaction**, sur celle que vous comptez (le cours).

## Changer une route

Dans l'onglet **Réglages** d'un workflow HTTP, changer la **Méthode** ou le **Chemin** de la route écrit ensemble, en brouillons, le workflow et le contrôleur de son module : changée d'un côté seulement, la route répondrait 404. Là où aucun contrôleur du projet ne la sert, la route est en lecture seule et la vue Code dit ce qu'il y a. L'**Accès** est [un réglage à part](access.md).

## Champs rendus

Un ajout, une mise à jour et une suppression proposent **Champs rendus** : les colonnes de la ligne que l'étape rend aux suivantes. Sans aucune colonne choisie, l'étape ne rend rien.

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

Une route qui dépasse la limite répond `500` avec une phrase qui dit pourquoi : la limite et le moyen de la relever
en développement, une phrase simple en production, où le détail du code reste dans les journaux.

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
