# Commiter et fusionner

Vos changements restent des brouillons tant que vous ne les commitez pas. Les commits et les fusions sont signés avec votre compte.

## Commiter vos changements

1. Ouvrez **Changements** : les brouillons sont listés par dossier, chacun avec ses différences. Cliquez un dossier pour le replier ou le déplier.
2. Cochez ce qui entre dans le commit.
3. Dites ce que vous avez changé en quelques mots (un type comme `feat:` ou `fix:` seulement là où le projet en demande un), lisez les avertissements, puis validez.

> Après le commit, les vérifications tournent en arrière-plan et Dev est redéployé.

Si la branche a changé sous un brouillon, fusionnez-le d'abord dans l'éditeur. Une nouvelle version d'un workflow est dite en une phrase, puis ce qui change en mots simples.

## Les avertissements avant commit

| La fenêtre signale                                             | Ce qu'il faut faire                |
| -------------------------------------------------------------- | ---------------------------------- |
| Un fichier nécessaire non coché                                | Le cocher                          |
| Des erreurs TypeScript, avec le fichier et la ligne de chacune | Cliquer le fichier et les corriger |
| Une [nouvelle version](workflows.md#versions) d'un workflow    | Lire pourquoi elle est nécessaire  |
| Des données de Dev perdues, changées ou refusées               | Cocher la case pour confirmer      |

La fenêtre vérifie chaque fichier coché, ouvert ou non, et rappelle les avertissements de l’éditeur.

## Lancer les tests

En haut de l'éditeur, **Activité** rassemble ce qui tourne ou a réussi sur la branche : vérifications, tests, paquets, migration de la base, déploiement de Dev. Elle compte ce qui est en cours. Cliquez-la, puis une ligne pour déplier son détail et ses boutons. Ce qui échoue ou vous attend garde un badge à part.

La ligne des tests dans **Activité** (leur badge une fois en échec) lance les tests de la branche et montre leur sortie sous « Voir le détail ». Ils portent sur ce qui est commité, pas sur les brouillons, sur une base vide créée pour l’exécution et supprimée ensuite.

Quand les vérifications, les tests ou un déploiement échouent, « Voir le détail » s'ouvre sur l'étape en échec : la fin de sa sortie, où l'outil dit pourquoi il s'est arrêté, vient d'abord, et le journal complet est un clic plus bas. Les étapes réussies tiennent en une ligne, leur journal à un clic.

Là où l'outil n'a pas de base à leur donner, des tests qui en ont besoin disent « Tests sans base » : cela ne met pas votre code en cause.

## Gérer les branches

Dans le menu des branches au-dessus des fichiers :

- **Créer une branche depuis…**
- **Télécharger le code de…**, en zip, tant que le projet n'a pas de dépôt distant.
- **Supprimer la branche…**, sauf la branche par défaut ou celle d'un environnement. La fenêtre dit d'abord ce qui est perdu, puis demande le nom.

## Fusionner des branches

1. Dans le menu des branches, choisissez **Fusionner dans une autre branche…** puis la cible. La fenêtre propose la branche de Dev ; depuis celle-ci, celle de Staging ; sinon la branche par défaut.
2. La fenêtre dit ce qu'elle va faire (avance rapide, commit de fusion, rien) et combien de commits elle apporte.
3. Si les deux branches ont changé les mêmes fichiers, **Régler les conflits** : gardez un côté ou écrivez le texte. C'est enregistré en un commit.
4. Si les dernières vérifications de la branche ont échoué, ou si une migration ne s'applique pas, un bloc ambre le dit et le bouton devient **Fusionner quand même** : c'est un avertissement, la fusion reste à vous.
5. Fusionnez. Pour la branche protégée d'un environnement, tapez le nom de l'environnement. Un avis dit quand la fusion est faite.

Avec un dépôt distant, l'outil récupère d'abord les branches et pousse le résultat. Si une branche a bougé entre-temps, la fusion est refusée et vous vérifiez de nouveau.
