# Les tables

Décrivez vos données dans un formulaire. Vous n'écrivez jamais de migration : après le commit, l'outil la génère et la commite aussi.

Une table peut être créée avant toute API ; la fenêtre dit alors que rien ne la lit encore.

## Les colonnes

| Vous voulez…                        | Faites ceci                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Ajouter une colonne vite            | **Ajouter une colonne** : un texte facultatif nommé `colonne_1`, à renommer et retyper dans sa ligne |
| Tout choisir d'abord                | **Décrire une nouvelle colonne**                                                                     |
| Limiter à une liste de valeurs      | Cochez **Une liste de valeurs** (sans valeur par défaut, pas pour une relation)                      |
| Changer une valeur par défaut       | Le crayon à côté, puis Entrée                                                                        |
| Vérifier un texte                   | Un **Format** (e-mail, URL, UUID, date, IP…) ou un motif **Personnalisé**, pas les deux              |
| Documenter une table ou une colonne | Le bouton livre : un nom d'affichage et une documentation, gardés en commentaires dans le code       |

## Renommer ou changer une colonne

Renommer une colonne (ou un champ d'un événement) la renomme dans le code qui la lit. Chaque fichier changé devient un brouillon ; ce qui doit être fait à la main est listé avec fichier et ligne. TypeScript doit être prêt.

Le crayon à côté du type le change. La valeur par défaut reste quand elle veut dire la même chose. Sur une liste de choix, il modifie aussi les valeurs : retirer une valeur que porte une ligne fait échouer la migration, et la fenêtre du commit le dit.

La clé d'une table se change dans la vue Code.

> Si une colonne a pu être renommée plutôt que supprimée puis créée, l'outil vous le demande. Il ne le demande pas pour une colonne renommée avec l'outil : ses valeurs sont gardées. Quand TypeScript ne répond pas (la branche n'est pas encore installée, ou il ne répond plus), une colonne renommée dans le formulaire l'est dans son fichier seulement, et le formulaire le dit : le code qui la lit n'est pas suivi.

## Options d'une colonne

Les options d'une colonne sont des étiquettes : **Facultatif**, **Unique**, **Privée**, **Liste de valeurs**, **Clé primaire**. Dans **Nouvelle table**, elles sont dans un seul champ de la colonne ; dans le formulaire d'une table, ce sont les étiquettes de sa ligne, et le **+** en bout de ligne en ajoute une. Deux étiquettes qui s'excluent disent pourquoi (_pas avec Unique_, _pas avec une liste_). Changer le type ouvre une fenêtre depuis le type lui-même.

Dans une fenêtre étroite, les boutons d'une colonne passent dans son menu **⋯** (**Actions de** et le nom de la colonne).

Une relation dit **À la suppression**, dans le formulaire de la table et dans la fenêtre du type : **Refuser** (la ligne ne peut pas être supprimée tant qu'une autre la désigne), **Supprimer aussi ces lignes**, ou **Vider le champ**.

Une ligne qui en désigne une autre est nommée par une colonne dont le nom distingue les lignes (nom, titre, e-mail…), seule. Sans elle, elle est nommée par le début de sa clé, à côté du texte.

## Unicité, index et règles

- **Unicité et index** couvre plusieurs colonnes : _Unique sur nom, ville_ interdit deux lignes avec le même couple ; un index accélère les recherches. L'ordre des colonnes est celui de l'index.
- Une unicité sur une colonne de texte, même seule, peut aussi ignorer la casse, avec l'option **Ignorer la casse** (une étiquette de la colonne, proposée une fois qu'elle est Unique) : `Ann@x.org` et `ann@x.org` sont alors la même valeur, et la seconde est refusée. La valeur est gardée telle que saisie. Une étape qui cherche une ligne par cette colonne la compare toujours à l'identique, et un ajout qui met à jour ne peut pas la prendre comme colonne qui trouve la ligne.
- **Une contrainte sur la ligne** compare des colonnes, comme `value.maximum >= value.minimum * 2`. Elle accepte des nombres, du texte, `+ - * / %`, des comparaisons, `&&`, `||` et `!`.

## Supprimer

> Supprimer une table ou une colonne supprime ses données dès que la migration est appliquée. Changer un type peut changer les valeurs pour de bon : un décimal devenu entier est arrondi, un texte plus long que la nouvelle longueur est coupé. La fenêtre du commit le dit avant.
