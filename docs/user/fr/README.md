# Guide d'utilisation

Pour les personnes qui construisent des applications avec l'outil. Il n'y a pas besoin de connaître
son propre code.

## Par où commencer

- [Votre premier projet](first-project.md) : d'une page vide à un workflow qui tourne.
- [Workflows](workflows.md) : étapes, attentes, échecs et versions.
- [Environnements](environments.md) : Local, Dev, Staging et Production.
- [Travailler soi-même sur le code](your-code.md) : le dépôt, ses commandes, quitter l'outil.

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

`Ctrl K` va n'importe où (tapez le nom d'un environnement pour atteindre ses pages, ou celui d'une application pour l'ouvrir), et `?` liste les raccourcis clavier. Sur une page du guide, `/` y cherche.

Changer votre mot de passe ou votre adresse, ou supprimer votre compte, redemande votre mot de passe
actuel. Mot de passe oublié ? Demandez à un administrateur : dans **Administration**, onglet **Personnes**, il vous fait un lien
qui ne sert qu'une fois, pendant une heure.
