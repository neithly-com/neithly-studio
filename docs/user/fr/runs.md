# Runs et monitoring

Retrouvez ce qui s'est passé dans un environnement, et agissez.

## Retrouver un run

**Runs** liste les runs d'un environnement, en direct. Filtrez par workflow, statut, version,
période, durée, erreur, entrée ou étape, et enregistrez un ensemble de filtres comme une **vue**. `j`
et `k` passent d'un run au suivant, avec ses détails à côté de la liste. Le **⋯** d'un run, ou un
clic droit dessus, ouvre son menu : l'ouvrir, copier son identifiant ou son lien, ne montrer que son
workflow, ou agir dessus.

| Statut                       | Sens                                                    |
| ---------------------------- | ------------------------------------------------------- |
| **En file**                  | Attend un processus libre                               |
| **En cours**                 | Une étape tourne                                        |
| **En sommeil**               | En pause jusqu'à une date                               |
| **Attend un événement**      | Attend cet événement, ou que son délai soit écoulé      |
| **En pause**                 | Mis en pause par quelqu'un                              |
| **Bloqué · version absente** | Aucune application qui tourne n'a le code de sa version |
| **Terminé**                  | Fini, avec son résultat                                 |
| **Échoué**                   | Fini sur une erreur                                     |
| **Annulé**                   | Arrêté par quelqu'un                                    |

Un sommeil ou une attente que le mode test a terminé plus tôt le dit dans son étape : **Durée prévue** et **Fin : Écourtée par le mode test** (une application dont le code de l'outil est à jour).

## Appels de routes

Une route répond tout de suite : elle ne crée pas de run. **Runs › Appels de routes** compte les
appels des dernières 24 heures par workflow : réussis, refusés, échoués, et le dernier problème. Seules les routes qui lancent un workflow sont
comptées : une route écrite à la main dans un controller ne l'est pas, le compteur reste donc à 0
pour une application qui n'en a pas.

| Résultat   | Signification                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| **Réussi** | L'appelant a eu sa réponse                                                                              |
| **Refusé** | Le workflow a dit non, avec un 4xx : un créneau déjà pris, un mauvais mot de passe. Rien n'est en panne |
| **Échoué** | Quelque chose a cassé, avec un 5xx : une variable absente, une base qui ne répond pas                   |

Un refus n'est jamais compté comme un échec : il a son propre compte, en ambre, sur le tableau de bord, dans les graphes et dans **Monitoring**, hors du taux d'échec. Les échecs affichés sont ceux des runs et des appels ensemble (« 0 run · 2 appels »).

| À savoir                                                                     | Règle                                                                                                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| L'onglet **Runs** d'un workflow                                              | Ses 20 derniers appels refusés ou échoués, avec leur cause ; un refus ne chasse jamais un échec. **Voir les logs** ouvre les lignes de la requête |
| Ce que l'appel a envoyé                                                      | Pas gardé : il peut contenir des données personnelles                                                                                             |
| Requête arrêtée avant le workflow (clé absente, corps invalide, pas de tour) | Comptée, pour le workflow de sa route                                                                                                             |
| Routes des modules (une connexion)                                           | Ce ne sont pas des workflows : lisez-les dans **Monitoring** et les logs                                                                          |

Ces comptes demandent que le [code de l'outil soit à jour](branches.md#updating-the-code-of-the-tool) dans le projet. Avant cela, les refus sont comptés avec les échecs, dans les graphes seulement.

## Lire un run

Sa page donne une chronologie des étapes, ce sur quoi chacune a travaillé, son résultat, ses essais
et son erreur. Les noms qui ressemblent à des secrets (`password`, `token`, `apiKey`…) sont masqués
dans les entrées des étapes. Les autres valeurs sont montrées telles quelles : ne journalisez pas ce
que personne ne doit lire.

Le détail d'une étape a des onglets **Entrée**, **Sortie** et, pour une étape échouée, **Erreur**,
comme la réponse d'une API. Le nom du workflow, en haut de la page, ouvre sa page.

**Organigramme** et **Pile**, à côté de **Chronologie**, posent le run sur le code de sa propre
version, tel que la branche de l'environnement l'a (ou le dernier commit qui l'avait, pour une
ancienne version) : chaque étape dit si elle est faite, en cours, échouée ou pas encore atteinte.
Un bloc **Transaction** le dit aussi, et **Annulée** s'il a échoué : aucune écriture de ses étapes
n'est gardée. Un
clic sur une étape que le run a traversée ouvre son détail, comme dans la chronologie. Sans dépôt
dans l'outil, seule la chronologie lit le run.

Quand l'application s'arrête au milieu d'une étape, l'étape tourne à nouveau à son prochain
démarrage. La page dit combien de fois, car un e-mail ou un paiement a pu partir deux fois. Une étape
qui arrête ou fige l'application trois fois de suite échoue, pour que l'application puisse de
nouveau répondre : corrigez son code, puis **Réessayer**. Un déploiement qui arrête l'application ne
compte pas.

## Agir dessus

| Action              | Effet                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| **Annuler**         | S'arrête après l'étape en cours. Rien n'est défait                                                      |
| **Mettre en pause** | S'arrête avant l'étape suivante, jusqu'à **Reprendre**                                                  |
| **Réessayer**       | Reprend un run échoué à l'étape qui a échoué ; les étapes faites ne tournent pas à nouveau              |
| **Relancer**        | Lance un nouveau run, avec la même entrée : chaque étape tourne à nouveau, paiements et e-mails compris |

La page d'un run garde ses essais d'avant chaque reprise, et nomme le run dont il a été relancé et
ceux qui ont été relancés depuis lui.

Sur la page d'un workflow, **Suspendre** empêche de nouveaux runs de commencer. Les runs en cours
continuent.

## Monitoring

**Monitoring** montre les runs dans le temps, leurs durées, les étapes les plus lentes et les erreurs
les plus fréquentes. Pour chaque API, il ajoute les requêtes, les temps de réponse, la mémoire et les
derniers journaux ; la page d'une API a les mêmes deux blocs dans son onglet **Monitoring**. Ces mesures sont gardées en mémoire par l'application et repartent de zéro avec
elle. Pour un historique plus long, [envoyez-les à un collecteur OpenTelemetry](code-reference.md#logs-and-traces).

La console appelle aussi chaque API, pour la lire. Ses propres appels sont masqués des routes et des
journaux ; **Afficher les appels de la console** les montre à nouveau.

## La base de données

**Base de données** s'ouvre sur une carte par table, avec une recherche. Une carte montre une ligne comme un objet : chaque colonne, son type, `?` quand elle peut être vide, sa clé et la table vers laquelle elle pointe. Son onglet **Schéma** dessine les tables sur un canevas et allume les relations sous le pointeur.

| Dans les lignes d'une table | Ce que cela fait                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Étiquette d'extension       | Marque une table qu'une extension a apportée                                                                                     |
| Colonne privée              | Démarre masquée (`privateColumn(…)`, voir les [colonnes privées](your-code.md#a-private-column)) ; le panneau Colonnes la montre |
| Valeur liée                 | Ouvre cette ligne dans un tiroir, en lecture seule ; ses propres valeurs liées ouvrent la suivante                               |
| **Filtrer**                 | Des filtres reliés par « et » ou « ou », en groupes qui s'imbriquent, comme la condition d'un Si                                 |
| Vues                        | Un tri et des filtres gardés sous un nom, dans ce navigateur                                                                     |
| Ajouter, changer, supprimer | Une ligne à la fois, en formulaire ou en JSON. **Il n'y a pas d'annulation**                                                     |
| Importer                    | Un fichier (CSV, TXT, JSON, ou les `INSERT` d'un fichier SQL) ou des cellules collées                                            |

Sur l'import :

- La première ligne peut nommer les colonnes comme un tableur les écrit (`Catégorie` pour `categorie`) ; une valeur d'une liste peut différer par la casse ou les accents.
- Un guillemet jamais fermé, une ligne avec un autre séparateur, une valeur obligatoire manquante ou hors liste sont refusés dans l'aperçu, avec la ligne.
- Un texte dans une colonne de nombres est marqué dans l'aperçu, et rien n'est importé tant qu'il n'est pas corrigé.
- Un zéro devant un nombre ne reste pas : `0612…` est ajouté comme `612…`.

> Un environnement protégé est ici en lecture seule, sauf pour [l'accès d'une personne](access.md#give-a-role-or-block-someone). Ailleurs, une API qui tourne en production n'accepte les écritures qu'avec `ADMIN_DATA_WRITES=on`.
