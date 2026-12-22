# Guide d'utilisation

Pour les personnes qui construisent des applications avec l'outil. Il n'y a pas besoin de connaître
son propre code.

1. [Installation](installation.md) : le lancer, le mettre à jour, le sauvegarder.
2. [Votre premier projet](first-project.md) : d'une page vide à un workflow qui tourne.
3. [Projets et dépôts](projects.md) : applications, extensions, branches, remotes, demandes de
   fusion.
4. [L'éditeur](editor.md) : workflows, tables, événements, code et commits.
5. [Workflows](workflows.md) : étapes, attentes, échecs, versions.
6. [Environnements](environments.md) : Local, Dev, Staging et Production.
7. [Runs et monitoring](runs.md) : retrouver ce qui s'est passé, et agir.
8. [Travailler soi-même sur le code](your-code.md) : le dépôt, ses commandes, quitter l'outil.
9. [Travailler avec un assistant IA](ai-assistants.md) : laisser un assistant lire vos projets.

## Les mots employés

| Mot               | Sens                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------- |
| **Projet**        | Un dépôt, avec ses applications et ses environnements                                        |
| **Application**   | Un dossier de `apps/` : une API, ou un site web                                              |
| **Environnement** | Un endroit où le projet tourne : Local, Dev, Staging, Production                             |
| **Workflow**      | Une suite d'étapes, lancée par une requête HTTP ou un événement                              |
| **Run**           | Une exécution d'un workflow                                                                  |
| **Étape**         | Une partie d'un run qui est enregistrée : une fois faite, elle ne tourne plus jamais         |
| **Événement**     | Un fait avec un nom et une charge utile, comme `order.shipped`. Il lance ou reprend des runs |
| **Brouillon**     | Un changement fait dans l'éditeur et pas encore commité                                      |

Ce guide est aussi dans l'outil : **Guide**, en bas de la barre latérale, et le **?** en haut d'une
page, qui ouvre la section qui en parle.

La langue, le thème, la densité et les dates sont dans **Préférences**, et restent dans votre
navigateur. **Compte**, **Préférences**, les raccourcis et **Se déconnecter** sont dans le menu de
votre nom, en bas de la barre latérale. Votre compte est dans **Compte** : votre image, nom, adresse e-mail et mot de passe (chaque ligne a un bouton **Modifier** qui ouvre son formulaire sur place), vos clés d'accès,
votre compte GitHub, les appareils connectés (déconnectez-en un que vous ne connaissez pas), vos clés
d'API, ce qui s'est passé sur le compte, et un moyen de le supprimer. Changer le mot de passe ou
l'adresse, ou supprimer le compte, redemande votre mot de passe actuel.

Si vous oubliez votre mot de passe, demandez à un administrateur : dans **Personnes**, il vous fait un lien qui
ne sert qu'une fois, pendant une heure. Ouvrez-le et choisissez un nouveau mot de passe.
Appuyez sur `Ctrl K` pour aller n'importe où, et sur `?` pour voir les raccourcis clavier.
