# L'éditeur

L'éditeur travaille sur une branche du projet. Vos changements sont des brouillons, gardés sur le serveur, jusqu'à ce que vous [commitiez](commit.md).

## S'y retrouver

L'explorateur montre le projet par ses **éléments** ou par ses fichiers. La fin du nom d'un fichier en fait un élément :

| Fichier        | Élément                                   | Vues                     |
| -------------- | ----------------------------------------- | ------------------------ |
| `.workflow.ts` | Workflow                                  | Organigramme, Pile, Code |
| `.function.ts` | Fonction partagée par plusieurs workflows | Code                     |
| `.event.ts`    | Événement                                 | Formulaire, Code         |
| `.table.ts`    | Table de la base de données               | Formulaire, Code         |

- **Clic droit** sur un dossier pour créer ou supprimer, sur un fichier pour renommer, déplacer ou supprimer.
- La fenêtre qui crée un workflow, une fonction ou un événement dit le dossier où il va : changez-le là. Le nom d’une fonction devient des mots en minuscules avec des tirets à mesure que vous l’écrivez.
- **+** crée un workflow, une fonction, un événement ou une table.
- **Éléments**, sous les fichiers, liste ceux de la branche, brouillons compris. Un clic ouvre le fichier. Un workflow gardé en plusieurs versions est une seule ligne, la dernière, marquée `v3 · actuelle` : la flèche à côté déplie les anciennes. Tirez son bord bas pour changer sa hauteur.
- **Tout replier** referme tous les dossiers.
- **La recherche** parcourt toute la branche.
- Les fichiers système (configuration des outils, paquets du moteur) sont grisés : le réglage **Fichiers secondaires** les cache ou les montre.

Partout où la console demande une branche, une table, un événement, un workflow ou une application, le champ est une barre de recherche : cliquez pour voir tous les choix, tapez pour les filtrer.

TypeScript a besoin des paquets de la branche. Quand vous ouvrez une branche qui n'en a pas encore,
l'éditeur les installe de lui-même : la barre d'état dit « Installation de la branche en cours… », et
TypeScript démarre dès qu'elle est finie, sans rien presser. Si l'installation échoue, la barre le dit,
avec **Voir le journal** et **Réessayer** ; elle n'est pas relancée toute seule. Quelqu'un qui ne peut
que lire ne lance jamais d'installation. Tant que la branche n'est pas installée, ou qu'un fichier non validé ajoute un paquet, l'import d'un
paquet que TypeScript ne trouve pas n'est pas compté comme une erreur : les vérifications tranchent une
fois les paquets là. Les paquets d'une branche que personne n'a ouverte depuis deux
semaines sont retirés, et réinstallés quand on l'ouvre.

## Dossiers

Supprimer un dossier supprime ses fichiers (200 au plus) dans vos changements : rien ne quitte la branche avant le commit. La fenêtre dit ce qu'il retire d'autres fichiers, ce qui s'en sert encore, et quelle application part avec lui. Un dossier qui contient des migrations ne peut pas être supprimé.

L'outil reconnaît une application au `package.json` de son dossier : supprimez ce fichier, et l'application n'est plus construite ni déployée depuis cette branche.

Git ne garde pas de dossier vide : l'outil ajoute un `.gitkeep` vide quand un commit supprime le dernier fichier d'un dossier, et le retire quand un fichier revient.

## Plusieurs personnes sur un fichier

Les brouillons d'une branche sont partagés par toutes les personnes qui modifient le projet.

- Si quelqu'un a enregistré un fichier depuis que vous l'avez ouvert, l'éditeur le dit avant que vous tapiez.
- Votre prochain enregistrement n'écrase pas le sien : l'outil fusionne les deux textes, comme git.
- Seules les lignes changées par les deux sont des conflits, marqués dans le fichier. Réglez-les avant le commit.
- Si quelqu'un enregistre après votre dernier enregistrement, l'éditeur dit qui et quand. **Fusionner les deux** réunit les textes, et **Reprendre son brouillon** affiche le sien. **Garder mon texte…** montre d'abord les lignes qui disparaîtraient du sien, puis le remplace.

## Documentation

La documentation de votre projet, c'est son `README.md` et les fichiers Markdown de `docs/`.

1. L'accueil de l'éditeur liste ses pages. **Nouvelle page** en crée une dans `docs/` à partir de son titre.
2. Un fichier Markdown s'ouvre avec sa source et son aperçu côte à côte. Glissez la barre entre eux pour les redimensionner.
3. Dans l'aperçu, un lien vers une autre page (`[Installer](setup.md)`) l'ouvre dans l'éditeur.
