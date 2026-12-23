# Guide d'utilisation

Pour les personnes qui construisent des applications avec l'outil. Il n'y a pas besoin de connaître
son propre code.

## Par où commencer

| Vous voulez…                             | Lisez                                           |
| ---------------------------------------- | ----------------------------------------------- |
| Partir de rien jusqu'à un workflow       | [Votre premier projet](first-project.md)        |
| Connaître les étapes, attentes et échecs | [Workflows](workflows.md)                       |
| Déployer votre application               | [Environnements](environments.md)               |
| Travailler vous-même sur le code         | [Travailler soi-même sur le code](your-code.md) |

## Les mots employés

| Mot               | Sens                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------- |
| **Projet**        | Un dépôt, avec ses applications et ses environnements                                        |
| **Application**   | Un dossier de `apps/` : une API, ou un site web                                              |
| **Environnement** | Un endroit où le projet tourne : Local, Dev, Staging, Production                             |
| **Workflow**      | Une suite d'étapes, lancée par une requête HTTP, un événement ou un horaire                  |
| **Run**           | Une exécution d'un workflow                                                                  |
| **Étape**         | Une partie d'un run qui est enregistrée : une fois faite, elle ne tourne plus jamais         |
| **Événement**     | Un fait avec un nom et une charge utile, comme `order.shipped`. Il lance ou reprend des runs |
| **Brouillon**     | Un changement fait dans l'éditeur et pas encore commité                                      |

Ce guide est aussi dans l'outil : **Guide**, en bas de la barre latérale. Le **?** en haut d'une page
ouvre la section qui en parle. Sur une page du guide, appuyez sur `/` pour y chercher.

Dans le menu de votre nom, en bas de la barre latérale :

| Entrée             | Ce qu'elle contient                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Préférences**    | Langue, thème, densité et dates, gardés dans votre navigateur. Au départ, la console parle la langue de votre navigateur (français ou anglais), sinon l'anglais        |
| **Compte**         | Image, nom, adresse e-mail, mot de passe, clés d'accès, compte GitHub (là où il est proposé), appareils connectés, clés d'API, historique du compte, et sa suppression |
| Les raccourcis     | La liste des raccourcis clavier, aussi avec `?`. `Ctrl K` va n'importe où                                                                                              |
| **Se déconnecter** | Termine votre session                                                                                                                                                  |

Changer votre mot de passe ou votre adresse, ou supprimer votre compte, redemande votre mot de passe
actuel. Mot de passe oublié ? Demandez à un administrateur : dans **Personnes**, il vous fait un lien
qui ne sert qu'une fois, pendant une heure.
