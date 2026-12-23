# Éditeur visuel

Dessinez un workflow en organigramme ou en pile. Les deux se lisent dans le code et s'y écrivent : l'outil ne change que les lignes concernées, et garde vos commentaires et votre mise en forme.

## Les vues

Un workflow s'ouvre dans son organigramme, jusqu'à ce que vous choisissiez une autre vue. Votre choix est gardé dans ce navigateur. Un code sans forme visuelle s'affiche comme un nœud **Code**, gardé tel quel. Son tiroir montre le code en couleurs : TypeScript propose les variables, les propriétés et les fonctions pendant la frappe, et une erreur (une parenthèse oubliée, un texte multiplié) est dite sous le champ avant que rien ne soit écrit. Un calcul s'y écrit, en TypeScript.

Les fonctions et les contrôleurs ont les mêmes vues, en lecture seule : choisissez une étape ou une route par son nom au-dessus du schéma. Une partie ouvre sa ligne dans la [vue Code](code-view.md).

## Modifier un nœud

- **Cliquez** sur un nœud pour ouvrir son tiroir. Les groupes de réglages se replient d'un clic sur leur titre.
- **Clic droit** (ou touche menu) pour **Ouvrir**, **Renommer**, **Voir dans le code** ou **Supprimer**.
- Une petite marque signale un problème : rouge pour une erreur, orange pour un avertissement. Survolez-la pour le lire.
- La barre du haut compte les erreurs et les alertes de toute la branche. Cliquez sur le compteur pour les lister par fichier, le fichier ouvert en premier : cliquez sur une ligne pour aller à l'endroit, sur un nom de fichier pour replier ou déplier sa liste. Certaines ont un bouton qui les corrige.
- Une étape a un champ **Documentation**, gardé en commentaires `//` au-dessus d'elle dans le code.
- Les blocs de code montrent leur code, avec **Ouvrir dans l'éditeur**.

Quand une modification est refusée, l'outil dit pourquoi : le plus souvent un nom déjà pris, une valeur utilisée plus bas, ou du code qui n'existe que dans la vue Code.

## Déplacer des nœuds

- **Clic droit** sur un nœud, puis **Mettre dans un bloc**, pour l'entourer d'une nouvelle Transaction, d'un Essayer ou d'un Groupe.
- Pour plusieurs nœuds : cliquez sur le premier, puis sur le dernier avec la touche Maj, et faites un clic droit sur l'un d'eux. Ils doivent se suivre.
- **Sortir de save** place un nœud juste après son bloc. **Retirer le bloc, garder les étapes** enlève une Transaction, un Essayer ou un Groupe sans ce qu'il contient.
- **Glissez** un nœud après un court appui, dans l'organigramme ou la pile : un trait montre où il ira. Un trait rouge dit qu'il ne peut pas aller là, avec la raison à côté : souvent, un autre nœud utilise son résultat, et les deux se déplacent ensemble. Échap abandonne.
- **Ctrl Z** annule la dernière modification, **Ctrl Maj Z** la refait.

## Les valeurs

Une valeur d'un pas est de trois sortes :

| Sorte           | Ce que vous donnez                 |
| --------------- | ---------------------------------- |
| **Référence**   | Un nom que le code a à cet endroit |
| **Valeur fixe** | Un texte, un nombre…               |
| **Expression**  | Du code qui calcule la valeur      |

**Ajouter une valeur** (ou **Ajouter un champ**) liste les champs à choisir. Dans la liste des références, les noms d'un autre type que celui attendu viennent en dernier, grisés. Un champ de l'entrée qui ne peut pas aller dans le champ demandé (un texte simple pour une colonne date, l'entrée entière pour un texte) est refusé par une phrase, qu'il soit choisi ou tapé ; un jour ou une date et heure va dans une colonne date tel quel.

## Les conditions

La condition d'un **Si** a deux côtés, **Formulaire** et **En code**.

- Le formulaire liste des comparaisons reliées par _et_ ou _ou_. Un côté est comparé à un autre, ou un nom est testé seul (_est vrai_, _est faux_).
- _Est égal à_ avec **Rien (null)** à droite se lit _est vide_ dans le titre du nœud, et une ligne sous la comparaison le dit tant que le côté droit n'est pas donné.
- Un Si neuf n'a pas de condition : il est toujours vrai.
- **Ajouter un groupe** imbrique des conditions, sur trois niveaux au plus. Glissez la poignée d'une condition ou d'un groupe pour le déplacer.
- Le reste (un appel, une somme) reste **En code**.

## Les pas de base de données

Le tiroir commence par la **Table**.

- **Champs gardés** : des puces dans une liste avec recherche. Retirez-en une avec sa croix, ajoutez-en une en la choisissant ; l'objet rendu est redit dessous.
- **Où** : une ligne par condition. Choisissez _et_ ou _ou_ une fois par niveau dans **Reliées par**. Les groupes s'imbriquent sur trois niveaux.
- **Ajouter une colonne calculée** : **Concaténer**, **Calcul** ou **Date**, construits avec des listes. **Avancé** prend une expression (`prenom || ' ' || nom`, `total_cents * 2`) avec `+ - * / %`, `||`, `lower`, `upper`, `concat`, `coalesce`, `length`, `abs`, `round`, `year`, `month`, `day`, `days_between` et `add_days`.
- **Calculer sur une colonne** donne la **Somme**, la **Moyenne**, le **Minimum** ou le **Maximum** d'une colonne de nombres.

## Les pas d'extension

Un pas qui lance un nœud d'une extension a le nom et l'icône de ce nœud. Son tiroir est un **Formulaire** de ce que le nœud demande : une valeur par champ, avec son type et ses limites, et le mot **Obligatoire** à côté du nom d'un champ à donner. Un champ porte le nom que lui donne son extension, dans votre langue, avec son nom dans le code à droite ; sans cela, il montre son nom dans le code. **Code** montre l'appel à la place. Un champ qui n'est pas obligatoire se retire avec sa poubelle rouge.

## Ce qui lance un workflow

L'onglet **Réglages** le montre, sous **Lancé par** : **Requête HTTP**, **Événement** ou
**Planifié**. Changez d'événement en en choisissant un autre, et d'horaire avec ses champs. Changer de
sorte de départ réécrit l'entrée du workflow et ajoute sa route (`POST /<nom>`) ou la retire : on vous
le demande d'abord quand une route ou une entrée se perd. Un départ écrit autrement se change dans la
vue **Code**.
