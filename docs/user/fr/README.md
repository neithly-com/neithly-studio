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

Ce guide est aussi dans l'outil : **Guide**, en bas de la barre latérale, et le **?** en haut d'une
page, qui ouvre la section qui en parle.

La langue, le thème, la densité et les dates sont dans **Préférences**, et restent dans votre
navigateur. Tant que vous n'avez rien choisi, la console parle la langue de votre navigateur si elle
l'a (français ou anglais), et l'anglais sinon. **Compte**, **Préférences**, les raccourcis et **Se déconnecter** sont dans le menu de
votre nom, en bas de la barre latérale. Votre compte est dans **Compte** : votre image, nom, adresse e-mail et mot de passe (chaque ligne a un bouton **Modifier** qui ouvre son formulaire sur place), vos clés d'accès,
votre compte GitHub (là où l'outil le propose), les appareils connectés (déconnectez-en un que vous ne connaissez pas), vos clés
d'API, ce qui s'est passé sur le compte, et un moyen de le supprimer. Changer le mot de passe ou
l'adresse, ou supprimer le compte, redemande votre mot de passe actuel.

Si vous oubliez votre mot de passe, demandez à un administrateur : dans **Personnes**, il vous fait un lien qui
ne sert qu'une fois, pendant une heure. Ouvrez-le et choisissez un nouveau mot de passe.
Appuyez sur `Ctrl K` pour aller n'importe où, et sur `?` pour voir les raccourcis clavier.
Sur une page du guide, appuyez sur `/` pour y chercher.
