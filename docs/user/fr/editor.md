# L'éditeur

L'éditeur travaille sur une branche du projet. Ce que vous changez est gardé en brouillons, sur le
serveur, et entre dans le dépôt quand vous commitez.

Un commit, comme la fusion de deux branches, est signé avec votre compte : l'outil ne demande ni nom
ni e-mail. Quand un changement donne une nouvelle version à un workflow, la fenêtre du commit le dit en
une phrase courte, puis liste ce qui change en mots simples.

Partout où la console demande une branche, une table, un événement, un workflow ou une application,
le champ est une barre de recherche : cliquez-y pour voir tous les choix, tapez pour garder ceux qui
correspondent. Une branche se choisit dans la même liste que le menu de branche de l'éditeur, avec ses
dossiers, les environnements qui la suivent et un cadenas sur les branches protégées. Un petit choix
fixe (un rôle, une unité) reste une liste simple.

## Plusieurs personnes sur un fichier

Les brouillons d'une branche sont partagés par toutes les personnes qui modifient le projet. Quand
quelqu'un d'autre a enregistré le fichier depuis que vous l'avez ouvert, l'éditeur le dit avant que
vous tapiez. Votre prochain enregistrement n'écrase pas le sien : l'outil fusionne les deux textes
comme git et garde les changements des deux. Un message le dit. Seules les lignes que vous avez
changées toutes les deux sont des conflits, marqués dans le fichier : réglez-les avant le commit,
comme pour une fusion avec la branche. Le fichier n'est pas gelé pendant que l'autre enregistre :
un enregistrement dure un instant, et rien n'est perdu.

## S'y retrouver

L'explorateur montre le projet par ses éléments (workflows, fonctions, événements, tables) ou par ses
fichiers. Un clic droit sur un dossier permet d'y créer quelque chose ou de le supprimer, sur un
fichier de le renommer, de le déplacer ou de le supprimer. La fenêtre qui crée un workflow, une fonction ou un événement dit le dossier où il va : changez-le là. Le nom d’une fonction devient des mots en minuscules avec des tirets à mesure que vous l’écrivez. Sous les fichiers, **Éléments** liste les workflows, fonctions, événements et tables de la branche, brouillons compris : un clic ouvre le fichier qui le déclare. Tirez son bord bas pour changer sa hauteur. Un dossier que seul un `.gitkeep` vide retient le perd au commit qui y ajoute un fichier (un `.gitkeep` vide laissé à côté d'autres fichiers part au commit suivant, quoi qu'il change), et en retrouve un quand le commit en supprime le dernier fichier, pour que git garde le dossier. **Tout replier**, en tête de l'explorateur, referme tous les dossiers, et le **+** à côté crée un workflow, une fonction, un événement ou une table. La recherche parcourt toute la branche, et montre chaque ligne trouvée dans les couleurs de son fichier.
Les fichiers système, la configuration des outils et les paquets qui font tourner le moteur, sont
grisés : le réglage **Fichiers secondaires** les cache ou les montre comme les autres. La page des réglages dit aussi la vue où s'ouvre chaque type de fichier
(workflows, événements, tables, fichiers CSV et Markdown), tant que vous n'en choisissez pas une autre
dans l'éditeur.

Un dossier se supprime avec tous ses fichiers, 200 au plus, dans vos changements : rien ne quitte la
branche avant le commit. La fenêtre dit ce qu'il retire d'autres fichiers, ce qui se sert encore du
dossier, et quelle application part avec lui. Un dossier qui contient des migrations ne peut pas être
supprimé.

L'outil reconnaît une application au `package.json` de son dossier. Supprimez ce fichier, et l'outil
ne construit ni ne déploie plus l'application depuis cette branche ; le reste du dossier reste.

Ce qui fait d'un fichier un élément, c'est la fin de son nom :

| Fichier        | Élément                                   | Vues                     |
| -------------- | ----------------------------------------- | ------------------------ |
| `.workflow.ts` | Workflow                                  | Organigramme, Pile, Code |
| `.function.ts` | Fonction partagée par plusieurs workflows | Code                     |
| `.event.ts`    | Événement                                 | Formulaire, Code         |
| `.table.ts`    | Table de la base de données               | Formulaire, Code         |

## Vues visuelles

Un workflow s'ouvre dans son organigramme, jusqu'à ce que vous choisissiez une autre vue : la
dernière choisie est gardée, dans ce navigateur.

L'organigramme et la pile se lisent dans le code, et s'y écrivent. L'outil ne change que les lignes
concernées, et garde vos commentaires et votre mise en forme.

Une fonction et un contrôleur ont les mêmes vues, en lecture : chaque étape d'une fonction et
chaque route d'un contrôleur se dessine comme un workflow, une à la fois, choisie par son nom
au-dessus du schéma. Une partie ouvre sa ligne dans la vue Code. On ne les écrit pas encore depuis
le schéma : changez-les dans le code.

Certains codes n'ont pas de forme visuelle. Ils s'affichent comme un nœud **Code**, gardé tel quel,
que vous changez dans la vue Code. Rien n'est perdu en changeant de vue.

La condition d'un Si a deux côtés, **En code** et **Formulaire** : le formulaire, montré d'abord, liste des comparaisons reliées par _et_ ou _ou_, comme le filtre de **Lire une ligne**. Chaque condition se présente comme un filtre : son côté gauche, la comparaison, puis son côté droit, chaque côté étant une valeur donnée en **Référence**, **Valeur fixe** ou **Expression**. Une comparaison oppose deux côtés, ou teste un nom seul : _est vrai_ ou _est faux_ (`!paid`). Un Si neuf commence sans condition, ce qui est toujours vrai. Le formulaire est proposé dès que la condition est faite de telles comparaisons ; le reste (un appel, une somme) reste **En code**. Chaque groupe a son propre interrupteur _et_/_ou_ ; **Ajouter un groupe** en imbrique un dans un autre (trois groupes de profondeur au plus sous la condition, chacun avec une bordure de sa couleur), et la poignée à côté d'une condition ou d'un groupe la glisse ailleurs, dans son groupe ou dans un autre.

Une valeur d'un pas est une **Référence** (un nom que le code a à cet endroit), une **Valeur fixe** ou une **Expression**. Quand le champ ou la colonne dit le type d'une valeur fixe (un texte, un nombre), aucun type n'est demandé : vous tapez la valeur seule. **Ajouter une valeur** (ou **Ajouter un champ**) ouvre d'abord la liste des champs ou des colonnes à choisir : un nouveau reçoit sa ligne, où vous donnez sa valeur ; un champ déjà là se modifie à sa place. Chaque valeur prend toute la largeur de sa ligne, sous sa poubelle rouge, qui la retire, ou renonce à un champ en cours d'ajout.

Le tiroir d'un pas qui lit ou écrit la base commence par sa **Table**, une liste sur toute la largeur du tiroir : choisissez-y une autre table. Les colonnes qu'une lecture garde (**Champs gardés**) sont des puces dans une liste avec recherche : retirez-en une avec sa croix, ajoutez-en une en la choisissant dans la liste ; l'objet rendu est redit dessous. Chaque condition de **Où** est une ligne : sa colonne, aussi large que le tiroir le permet, sa comparaison, puis une poubelle rouge qui la retire ; une condition en cours d'ajout a la même ligne, sa poubelle y renonçant, et s'écrit dès qu'elle est complète (une comparaison comme _est vide_ tout de suite, une autre dès que sa valeur est donnée). Les conditions d'un niveau sont toutes reliées par _et_ ou toutes par _ou_, choisi une fois dans **Reliées par**, en haut du niveau : le **Où** lui-même, et chaque groupe, qui n'a pas de nom. **Ajouter un groupe** met un groupe à la fin d'un niveau, et un groupe va dans un groupe, sur trois niveaux au plus, chacun avec une bordure de sa couleur. La poignée à gauche d'une condition ou d'un groupe la glisse, après un appui court, ailleurs : dans son groupe, hors de lui ou dans un autre ; un trait montre où elle ira, et un groupe laissé vide disparaît.

Un pas qui lance un nœud d'une extension a le nom et l'icône de ce nœud. Son tiroir est un **Formulaire** de ce que le nœud demande : une valeur par champ, avec son type et ses limites, et le mot **Obligatoire** à côté du nom d'un champ à donner. Un champ porte le nom que lui donne son extension, dans votre langue, avec son nom dans le code à droite ; sans cela, il montre son nom dans le code. **Code** montre l'appel à la place. Un champ qui n'est pas obligatoire se retire avec sa poubelle rouge.

Un pas qui lit des lignes peut calculer une colonne : sous les colonnes gardées, **Ajouter une colonne calculée** prend un nom et un type : **Concaténer** (des colonnes et des textes, l'un après l'autre) **Calcul** (des colonnes et des nombres, avec `+ - * / %` entre eux) ou **Date** (l'année, le mois ou le jour d'une date, les jours entre deux dates, une date quelques jours plus tard), construits avec des listes, sans code à écrire. **Avancé** prend une expression sur les colonnes de la table (`prenom || ' ' || nom`, `total_cents * 2`), avec du texte, des nombres, `+ - * / %`, `||` et les fonctions `lower`, `upper`, `concat`, `coalesce`, `length`, `abs` et `round`, et `year`, `month`, `day`, `days_between` et `add_days` pour les dates. Elle est écrite dans le `select` du pas, et sa corbeille la retire.

Un nœud dont le code a un problème porte une petite marque, rouge pour une erreur et orange pour un avertissement ; survolez-la pour lire le problème. Cliquez sur un nœud pour ouvrir son tiroir, où vous changez ses réglages. Un bloc de code, et une étape écrite en code, y montrent leur code en couleur, avec un bouton **Ouvrir dans l'éditeur** qui mène à lui dans la vue Code. Une étape y a un champ **Documentation** : il est gardé en lignes de commentaire `//` au-dessus de l'étape dans le code, et lu depuis elles. Faites un clic droit sur un
Un nœud dont le code a un problème porte une petite marque, rouge pour une erreur et orange pour un avertissement ; survolez-la pour lire le problème. Cliquez sur un nœud pour ouvrir son tiroir, où vous changez ses réglages. Un bloc de code, et une étape écrite en code, y montrent leur code en couleur, avec un bouton **Ouvrir dans l'éditeur** qui mène à lui dans la vue Code. Les groupes de paramètres qui s'y trouvent (les entrées, le filtre, ce qui se passe quand aucune ligne n'est trouvée, les champs gardés, les échecs et nouveaux essais, le nom et la documentation), chacun sous un trait, se replient d'un clic sur leur titre, et restent repliés pour le nœud suivant, dans ce navigateur. Une étape y a un champ **Documentation** : il est gardé en lignes de commentaire `//` au-dessus de l'étape dans le code, et lu depuis elles. Faites un clic droit sur un
nœud, ou appuyez sur la touche menu dessus, pour l'**Ouvrir**, le **Renommer**, le **Voir dans le
code** là où il est écrit, ou le **Supprimer**. Renommer et supprimer ouvrent son tiroir sur son nom
ou sur la question qui vous demande de confirmer la suppression.

Le même menu déplace des nœuds qui existent. **Mettre dans un bloc** entoure le nœud d'une nouvelle
Transaction, d'un Essayer ou d'un Groupe ; pour en mettre plusieurs dans un même bloc, cliquez sur le
premier, puis sur le dernier avec la touche Maj, et faites un clic droit sur l'un d'eux : ils se
suivent dans la même liste. **Sortir de save** place un nœud juste après le bloc où il est, et
**Retirer le bloc, garder les étapes** enlève une Transaction, un Essayer ou un Groupe sans ce qu'il
contient. Vous pouvez aussi appuyer un instant sur un nœud et le glisser, dans l'organigramme comme
dans la pile : un trait montre où il ira, dans un bloc, hors d'un bloc ou plus haut. Quand le trait
est rouge, le nœud ne peut pas aller là, et la raison est écrite à côté : le plus souvent, un autre
nœud utilise son résultat, et les deux se déplacent ensemble. Échap abandonne un glisser. **Ctrl Z**
annule la dernière modification, et **Ctrl Maj Z** la refait.

Quand une modification est refusée, l'outil dit pourquoi. Les raisons les plus courantes sont un nom
déjà pris, une valeur utilisée plus bas, et du code qui n'existe que dans la vue Code.

L'étape **Calculer sur une colonne** donne la **Somme**, la **Moyenne**, le **Minimum** ou le **Maximum** d'une colonne de nombres : choisissez le **Calcul** dans son tiroir, puis la colonne **Sur la colonne**.

L'onglet **Réglages** d'un workflow montre ce qui le lance. Un départ par événement se change en choisissant un autre événement ; tout autre départ écrit `trigger: { type: "…" }` (http, cron, table, discord) se change dans la liste **Type de départ**, qui réécrit ce `type` et rien d'autre.

## Vue Code

La vue Code a la complétion, les erreurs, **Aller à la définition**, **Trouver les références**,
**Renommer le symbole** et **Formater le fichier**. Il faut que les paquets de la branche soient
installés, ce que l'outil fait de lui-même. Le panneau Problèmes rassemble ce qui ne va pas dans le
projet.

Le linter du projet (oxlint) marque ses remarques dans le code, à côté des erreurs de type, environ
une seconde après la dernière frappe. Survolez une marque pour la lire ; quand le linter a une
correction, elle est proposée sous le message.

L'onglet **Éditeur** des réglages du projet règle l'éditeur de code, dans ce navigateur et pour tous
les projets : **Formater en enregistrant** (Ctrl S formate un fichier TypeScript avec le formateur du
projet, puis l'enregistre), **Afficher les erreurs du linter** (désactivé, seules les erreurs de type
sont dessinées), **Couper les lignes longues**, la **taille** du code et ses **couleurs** : comme le
thème de la console, ou toujours sombres.

Les fichiers Python d'une application FastAPI sont colorés eux aussi, et leurs erreurs viennent de
Pyright, que l'extension FastAPI apporte. Pyright lit les bibliothèques que l'application a
installées : il attend donc que la branche soit installée, comme la barre d'état le dit. Il lit les
autres fichiers Python tels qu'ils sont commités.

**Lien vers une ligne.** Un clic sur un numéro de ligne sélectionne la ligne et copie le lien vers
elle ; Maj et un clic sur un autre numéro prend toutes les lignes entre les deux. **Copier le lien
vers cette ligne**, dans le menu du clic droit, fait de même depuis le curseur ou la sélection. Le
lien ouvre l'éditeur sur cette branche et ce fichier, ces lignes sélectionnées.

**Routes d'un contrôleur.** Un fichier de contrôleur dessine une route à la fois. Les routes sont
listées dans une colonne à gauche (chacune avec sa méthode en couleur ; glissez sa bordure pour la
dimensionner), et au-dessus du schéma viennent la méthode et le chemin de la route montrée, avec le
nom et la documentation du workflow qu'elle lance.

**En faire un module.** Dans le menu d'un dossier d'une application, **En faire un module** écrit son
module NestJS et l'ajoute au module au-dessus. Ce que ce module liste des fichiers du dossier (ses
workflows, fonctions, événements, contrôleurs) passe au nouveau, ainsi que les routes que ses
contrôleurs servent pour ces workflows, dans un contrôleur du dossier créé s'il n'en a pas. Une route
qui utilise autre chose que les workflows reste où elle est. Il en va de même quand vous déplacez un
fichier vers le dossier d'un autre module : le module de son nouveau dossier le liste, et celui qui le
listait ne le liste plus.

## Documentation

La documentation du projet, c'est son `README.md` et les fichiers Markdown de `docs/`, tels que GitHub
les montre. L'accueil de l'éditeur liste ses pages ; **Nouvelle page** en crée une dans `docs/` à
partir de son titre. Un fichier Markdown s'ouvre avec sa source et son aperçu côte à côte. Dans
l'aperçu, un lien vers une autre page (`[Installer](setup.md)`, depuis le dossier de la page) l'ouvre
dans l'éditeur. Glissez la barre entre la source et l'aperçu vers la gauche ou la droite (ou
déplacez-la avec les flèches ; un double clic partage de nouveau la largeur) : l'éditeur garde la
largeur choisie, pour la documentation d'un workflow aussi.

Dans la liste des noms qu'une valeur peut désigner, ceux d'un autre type que celui du champ (un nombre pour un texte, par exemple) viennent en dernier et sont grisés ; vous pouvez quand même les choisir.

## Tables

Ajoutez une colonne, choisissez son type, sa valeur par défaut et ses contraintes. Vous n'écrivez
jamais la migration : après le commit, l'outil la génère avec drizzle-kit et la commite à son tour.
Si une colonne a pu être renommée plutôt que supprimée puis créée, il vous le demande. Il ne le
demande pas pour une colonne que vous avez renommée avec l'outil, dans son formulaire ou dans la vue
Code : l'outil garde ses valeurs. Quand TypeScript ne répond pas (la branche n'est pas encore
installée, ou il ne répond plus), une colonne renommée dans le formulaire l'est dans son fichier
seulement, et le formulaire le dit : le code qui la lit n'est pas suivi.

**Unicité et index** liste ce qui couvre plusieurs colonnes : _Unique sur nom, ville_ interdit deux lignes avec le même couple, un index accélère les recherches sur ses colonnes. Ajoutez-en un avec son bouton : le bloc montre son genre et une liste des colonnes avec une recherche, dont les choix deviennent des puces ; leur ordre est celui de l'index (glissez une puce, ou déplacez-la avec Alt et les flèches). Retirez-le avec sa corbeille. Ils sont écrits en troisième argument de la table dans le code.

**Une contrainte sur la ligne** compare des colonnes de la même ligne, comme un maximum qui doit rester au-dessus d'un minimum. Son bouton ouvre le bloc avec son nom et son expression, un bloc de code sur `value` (`value.maximum >= value.minimum * 2`) qui propose `value`, puis les colonnes après `value.` ; elle accepte des nombres, du texte, `+ - * / %`, des comparaisons, `&&`, `||` et `!`. Elle est écrite comme un `check` nommé de la table, et listée sous _Règles écrites dans le code_, où sa corbeille la retire.

Dans les contraintes d'un champ texte, **Format** propose les formats usuels (email, URL, UUID, date, IP…) et **Personnalisé** : seul Personnalisé montre le champ **Motif**, une expression régulière. Un format et un motif ne vont pas ensemble : en choisir un retire l'autre.
Une table, et chaque colonne (avec son bouton livre), a un nom affiché et une documentation. Ils sont gardés dans le code en lignes de commentaire au-dessus d'elle (`// @name Factures` pour le nom), pour que la vue Code et le formulaire s'accordent.
Une nouvelle colonne peut être une liste de valeurs de son type : cochez **Une liste de valeurs**. Une liste n'a pas de valeur par défaut, et une relation ne peut pas être une liste.

**Ajouter une colonne** en écrit une aussitôt : un texte facultatif nommé `colonne_1` (puis `colonne_2`…), que vous renommez, retypez et contraignez dans sa ligne. Le crayon à côté d'une valeur par défaut transforme son texte en champ dans la cellule : tapez ou choisissez la valeur, Entrée, et la cellule la redit.

Renommer une colonne, ou un champ d'un événement, le renomme aussi dans le code qui le lit, dans
chaque application : chaque fichier changé devient un brouillon. Quand quelque chose doit s'écrire à
la main, l'outil donne le fichier et la ligne. TypeScript doit être prêt, comme le dit la barre
d'état.

TypeScript a besoin des paquets de la branche. Quand vous ouvrez une branche qui n'en a pas encore,
l'éditeur les installe de lui-même : la barre d'état dit « Installation de la branche en cours… », et
TypeScript démarre dès qu'elle est finie, sans rien presser. Si l'installation échoue, la barre le dit,
avec **Voir le journal** et **Réessayer** ; elle n'est pas relancée toute seule. Quelqu'un qui ne peut
que lire ne lance jamais d'installation. Les paquets d'une branche que personne n'a ouverte depuis deux
semaines sont retirés, et réinstallés quand on l'ouvre.

Le crayon à côté du type d'une colonne le change : choisissez le nouveau type, avec les valeurs d'une
liste ou la table vers laquelle pointe une relation. Le reste de la colonne reste tel quel ; sa
valeur par défaut reste quand le nouveau type la comprend de la même façon (un nombre, l'heure de
l'écriture), et part sinon. Sur une liste de choix, il modifie aussi les valeurs et garde le type :
retirer une valeur que porte une ligne fait échouer la migration, ce que la fenêtre du commit dit.
La clé d'une table se change dans la vue Code.

Supprimer une table ou une colonne supprime ses données dès que la migration est appliquée. Changer
le type d'une colonne peut changer ses valeurs pour de bon : un décimal devenu entier est arrondi, et
un texte plus long que la nouvelle longueur est coupé. La fenêtre du commit le dit avant que vous
commitiez.

## Commiter

**Changements** liste vos brouillons avec leurs différences. Cochez ce qui entre dans le commit. Des flèches passent d'un
changement au suivant, une icône ouvre le fichier dans l'éditeur, et la fenêtre se ferme d'elle-même
quand vous abandonnez le dernier changement. La fenêtre vous prévient :

- d'un fichier dont d'autres ont besoin et que vous n'avez pas coché ;
- des erreurs TypeScript dans les fichiers ouverts ;
- d'une [nouvelle version d'un workflow](workflows.md#versions), et de pourquoi elle est nécessaire ;
- de ce que le commit fait aux données de Dev : les lignes ou les valeurs qu'il efface, arrondit ou
  coupe, et les changements d'une table que ses lignes peuvent refuser. Cochez la case pour confirmer
  ce qui est perdu.

Si la branche a changé sous un brouillon, fusionnez-le d'abord dans l'éditeur. Après le commit, les
vérifications tournent en arrière-plan, et Dev est redéployé.

Les tests se lancent à la demande : le badge des tests, à côté de celui des vérifications, lance ceux
de la branche (ceux que le générateur a écrits et les vôtres) et montre comment ils se sont
terminés, avec leur sortie sous « Voir le détail ». Ils portent sur ce qui est commité, pas sur les
brouillons.

## Fusionner des branches

Les branches se gèrent ici seulement, dans le menu des branches au-dessus des fichiers : **Créer une
branche depuis…** en fait une, et pour la branche de travail, **Télécharger le code de…** la donne en
zip tant que le projet n'a pas de dépôt distant, et **Supprimer la branche…** la retire, sauf la
branche par défaut ou celle d'un environnement. La suppression dit d'abord ce qui part avec elle :
rien quand une autre branche a tous ses commits, sinon les commits perdus et les brouillons gardés,
et demande alors son nom. Une fois supprimée, l'éditeur ouvre la branche par défaut.

Le menu des branches propose aussi **Fusionner dans une autre branche…**. Choisissez la branche où fusionner :
la fenêtre dit ce que fait la fusion (une avance rapide, un commit de fusion, rien à fusionner),
combien de commits elle apporte, et liste les fichiers que les deux branches ont changés, qu'elle ne
fusionne pas : **Régler les conflits** garde un côté de chacun ou vous laisse écrire le texte, et l'enregistre en un commit sur la branche que vous fusionnez. La fusion se fait avec git, sur les commits que la fenêtre a montrés : si l'une des
branches a bougé entre-temps, elle est refusée et vous vérifiez de nouveau. Avec un dépôt distant,
l'outil récupère d'abord les branches et pousse la branche fusionnée. Quand c'est la branche protégée
d'un environnement, tapez le nom de l'environnement pour confirmer.
