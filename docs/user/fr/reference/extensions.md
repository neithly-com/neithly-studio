# Le SDK d'extension

Ce avec quoi on écrit une extension : `@neithly-com/sdk`, sous licence MIT (`@repo/extension-sdk` est le même, sous le nom qu'il a dans un projet). Seul `extension.ts` est obligatoire ; chaque contribution est dans un fichier reconnu à la fin de son nom, et exportée par défaut.

## Contributions

| Fonction          | Fichier         | Ajoute                                                                                                                                                    |
| ----------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineExtension` | `extension.ts`  | L'extension : `id`, `name`, `version`                                                                                                                     |
| `defineRoute`     | `*.route.ts`    | Une route                                                                                                                                                 |
| `defineProvider`  | `*.provider.ts` | Une façon de connecter les gens (`kind: "auth"`), le rôle d'une personne (`kind: "roles"`), ou un service prêté aux autres extensions (`kind: "service"`) |
| `defineNode`      | `*.node.ts`     | Un nœud de l'éditeur                                                                                                                                      |
| `defineTable`     | `*.table.ts`    | Une table                                                                                                                                                 |
| `defineHook`      | `*.hook.ts`     | Du code branché sur une prise                                                                                                                             |
| `defineCheck`     | `*.check.ts`    | Un contrôle des règles que l'extension garde dans le projet, lancé avec les contrôles du projet et montré avec ses problèmes                              |
| `privateColumn`   |                 | Une colonne que la console cache par défaut                                                                                                               |

## Paquets npm

Les `dependencies` de votre `package.json` sont les paquets dont votre code a besoin dans un projet : `"nodemailer": "^7.0.0"`. `build` les écrit dans les plans, et l'installation les ajoute au projet, qui garde sa version d'un paquet qu'il a déjà. Écrivez les versions `^7.0.0`, `~7.1.0` ou `7.1.2`. Ce que vous êtes seul à utiliser, le SDK compris, reste dans `devDependencies`.

## Réglages demandés à l'installation

| Fonction                            | Demande                                      |
| ----------------------------------- | -------------------------------------------- |
| `setting.boolean()`                 | Oui ou non. Peut changer les fichiers copiés |
| `setting.choice([...])`             | Un choix dans une liste. Pareil              |
| `setting.string({ env })`           | Un texte, dans la variable `env`             |
| `setting.number({ env })`           | Un nombre, dans la variable `env`            |
| `setting.secret({ env, generate })` | Un secret, dans la variable `env`            |

`target(kind)`, dans `include`, ne copie des fichiers que dans les applications de ce type.

## Champs d'une route

| Champ        | Effet                                                       |
| ------------ | ----------------------------------------------------------- |
| `method`     | `GET`, `POST`, `PUT`, `PATCH` ou `DELETE`                   |
| `path`       | Le chemin, qui commence par `/`                             |
| `summary`    | Une ligne, affichée dans la console et le document OpenAPI  |
| `access`     | `public`, `key`, `user` ou `{ role }`                       |
| `input`      | Schémas Zod de `body`, `query`, `params`, `headers`         |
| `output`     | Le corps de chaque réponse par statut                       |
| `rateLimit`  | `{ requests, seconds }` par adresse d'appelant, puis un 429 |
| `enabled`    | Ne monte la route que si les réglages le disent             |
| `middleware` | Exécutés dans l'ordre avant `handle`                        |
| `handle`     | Répond `{ status, body, headers }`                          |

## Fonctions courtes

La même extension, avec des fonctions qui disent d'abord leur nom et donnent les types à l'éditeur. Elles font ce que font les fonctions ci-dessus, qui marchent toujours.

> Une extension qui s'en sert demande Neithly Studio 2026.12.26 ou plus récent : `extension build` l'écrit dans `extension.json`.

| Fonction                                          | Importée de              | Pareil que                                                                              |
| ------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------- |
| `route.get`, `.post`, `.put`, `.patch`, `.delete` | `@neithly-com/sdk`       | `defineRoute`                                                                           |
| `node(nom, options, handler)`                     | `@neithly-com/sdk`       | `defineNode`                                                                            |
| `signIn(nom, handler)`                            | `@neithly-com/sdk`       | `defineProvider({ kind: "auth" })` : qui appelle, ou `null`                             |
| `hook.beforeRequest`, `.personCreated`            | `@neithly-com/sdk`       | `defineHook` sur `api.request@1`, `api.person-created@1`                                |
| `hook.nestModule(module)`                         | `@neithly-com/sdk`       | `defineHook` sur `nestjs.imports@1`                                                     |
| `hook.personStatus(handler)`                      | `@neithly-com/sdk`       | `defineHook` sur `api.person-status@1`                                                  |
| `action(nom, { on }, handler)`                    | `@neithly-com/sdk`       | Une action sur une personne, dans un fichier `*.action.ts` : voir plus bas              |
| `check(nom, handler)`                             | `@neithly-com/sdk`       | `defineCheck` : le handler dit chaque défaut avec `problem(fichier, message, chemin?)`  |
| `field(nom, schéma)`                              | `@neithly-com/sdk`       | Un champ d'un nœud, et son nom                                                          |
| `table(nom, colonnes)`                            | `@neithly-com/sdk/table` | `defineTable`                                                                           |
| `secret(colonne)`                                 | `@neithly-com/sdk/table` | `privateColumn`                                                                         |
| `event(nom, contenu)`                             | `@neithly-com/sdk`       | Un événement, dans un fichier `*.event.ts` : voir plus bas                              |
| `workflow(nom, { on }, handler)`                  | `@neithly-com/sdk`       | Un workflow, dans un fichier `*.workflow.ts` : voir plus bas                            |
| `toggle(nom)`, `choice(nom, [...])`               | `@neithly-com/sdk`       | `setting.boolean`, `setting.choice`                                                     |
| `text(nom)`, `number(nom)`, `generated(nom)`      | `@neithly-com/sdk`       | `setting.string`, `setting.number`, `setting.secret` ; la variable est nommée pour vous |

```ts
import { error, route } from "@neithly-com/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { orders } from "./orders.table";

export default route.get(
  "/orders/:id",
  { access: "user", output: { id: z.string(), total: z.number() }, errors: [404], limit: "60/min" },
  async ({ params, db }) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.id));
    if (!order) throw error(404, "No such order");
    return order;
  },
);
```

- Le handler reçoit `body`, `query`, `params`, `headers`, `request`, `user`, `settings`, `db` et `error`. Celui d'un nœud reçoit `input`, `caller`, `settings` et `db`. Tous deux reçoivent `emit`.
- `throw error(statut, message, { code })` répond `{ statusCode, error, message, code }`, la forme des erreurs du projet plus un `code` qui reste quand le message change. Sans `code`, c'est celui du statut : `not_found`. Les refus de l'outil en ont un aussi : `invalid_input` (400, avec `issues`), `sign_in_required`, `api_key_required` (401), `role_required` (403), `too_many_requests` (429).
- Les routes d'une extension suivent le projet : sous son préfixe global (`/api/orders` quand le projet sert tout sous `/api`), derrière les gardes et les intercepteurs qu'il a donnés à toutes ses routes, et listées à leur vraie adresse dans le document de l'API. Une garde du projet lit qui laisse entrer une route sur son handler : `Reflect.getMetadata(EXTENSION_ROUTE, context.getHandler())` (de `@repo/extension-sdk/nestjs`) donne `{ extension, method, path, access }`. Une garde ou un intercepteur limité à la requête (`Scope.REQUEST`) empêche l'application de démarrer quand une extension a des routes. Les pipes et les filtres du projet ne s'y appliquent pas.
- Ce que rend la route est vérifié et réduit à `output`. `status` change son statut, 200 sinon.
- `return reply(statut, corps, en-têtes)` répond avec un autre statut, de 200 à 399, ou avec des en-têtes. Son corps est lui aussi réduit à `output`.
- `errors` liste les statuts qu'elle lève, pour le document OpenAPI.
- Une extension peut être ajoutée avec une adresse de base (`/billing`) : toutes ses routes répondent dessous, après le préfixe du projet, et une mise à jour la garde. Une route sur `/` répond à l'adresse de base elle-même.
- `/health`, `/swagger` et `/docs` (`/swagger-json` et ses semblables compris), `/admin/v1` et toute autre version, et tout ce qui est en dessous sont réservés : le projet y répond lui-même. `extension check` refuse une route sur l'un d'eux, comme l'ajout, une mise à jour, et une adresse de base ou un chemin qui l'y mettrait.
- `table("users", …)` s'appelle `basic_auth_users` dans le projet : le nom de l'extension est ajouté devant à l'installation. Une colonne marquée `secret` est inscrite dans `secretColumns` de `extension.json` par `extension build` : l'outil ne la montre à personne.
- Les enums, les index et les `unique` nommés d'un fichier de table prennent le même préfixe : `pgEnum("status", …)` s'appelle `basic_auth_status`. Avec `defineTable`, écrivez-le vous-même : `check` le demande.
- Le projet exporte chaque table sous un nom à elle, `export default` compris : `users` de Basic Auth est `basicAuthUsers` dans `@repo/db`. Votre code continue d'importer `users` depuis son fichier. Écrivez un `pgEnum` dans un fichier `*.table.ts` et exportez-le, sinon la migration ne le crée pas.
- Quand le projet a déjà une table de ce nom, la fenêtre le dit avant d'écrire quoi que ce soit : donnez-y un autre nom à la table de l'extension.
- Les textes s'écrivent dans le code, en anglais, ou dans la langue que donne `language: "fr"` dans `extension.ts`. `locales/<langue>.json` les traduit, d'après le texte lui-même : `{ "Hash a password": "Hacher un mot de passe" }`. Un texte sans traduction s'affiche en anglais, sinon tel que vous l'avez écrit. `extension check` nomme une traduction que plus rien ne dit.
- La phrase de sa carte se traduit de la même façon, par la clé `extension.description` de `locales/<langue>.json` : `{ "extension": { "description": "Garde les équipes." } }`. `build` écrit les traductions sous `descriptions` dans `extension.json`, et la carte montre celle de la langue de la console, sinon `description`. Le nom d'une extension ne se traduit jamais.
- Un nœud sans `category` est rangé sous le nom de l'extension.
- `settings` tient ses types de `neithly.d.ts`, un fichier à côté de `extension.ts` qui reste chez l'auteur : il n'est pas copié dans les projets.
- Une route écrite pour `user` demande toujours un utilisateur : ouverte à une clé à l'installation, elle répond 401.
- `settings` contient aussi ce qui est gardé dans une variable. Une variable absente, ou un secret plus court que demandé, fait échouer l'appel qui la lit.
- `access` vaut `public`, `key` ou `user`, jamais un rôle : vous ne pouvez pas connaître les rôles d'un projet. La personne qui installe l'extension peut en exiger un, route par route.

## Tables du projet

Une extension peut travailler sur des tables que le projet a déjà, comme ses clients, plutôt que sur une table à elle. Elle demande des colonnes sous ses propres noms :

```ts
// people.ts
import { column, users } from "@neithly-com/sdk/table";
import { boolean, text } from "drizzle-orm/pg-core";

export const people = users.with({
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column("Blocked account", boolean(), { optional: true }),
});
```

- La personne qui ajoute l'extension dit quelle table contient les utilisateurs, et quelle colonne répond à chaque demande. Une colonne ou une table qui manque peut être créée à ce moment-là.
- Une nouvelle colonne est toujours facultative dans la base : la table peut avoir des lignes. Une valeur peut donc être `null`.
- `people.find(db, { email })`, `people.list(db, { where, limit })` et `people.update(db, id, values)` lisent et écrivent avec vos noms. `people.has("blocked")` dit si une colonne facultative a été associée.
- `blocked` a un sens : le projet refuse toute personne pour qui elle est vraie, sur ses routes et sur celles des extensions. Votre connexion donne l'`id` d'une ligne de cette table ; un identifiant sans ligne est refusé avec un 401.
- `people.link()` est la colonne d'une table à vous qui désigne une personne : ses lignes partent avec la personne.
- `tableType("Groups", { unique: true, columns: { … } })`, seul dans `groups.type.ts`, apporte un type à vous. `unique: false` permet à plusieurs tables de l'avoir.
- `tableType("Memberships", { unique: true, optional: true, columns: { … } })` est un type dont un projet peut n'avoir aucune table. Ajouter l'extension n'en demande pas ; donnez le type à une table plus tard, dans le formulaire de cette table. Son code lit `memberships.table()`, qui donne les lignes ou `undefined` tant qu'aucune table n'a le type, et ne compile pas avant de gérer ce cas. Rien ne pointe vers lui : un `link()` vers un tel type est refusé à la construction de l'extension. `optional` ne va qu'avec `unique: true`.
- Les réponses sont dans `packages/db/src/table-types.ts` du projet. Retirer l'extension les enlève et laisse les colonnes.
- Les libellés d'un type et de ses colonnes se traduisent par des clés de `locales/<langue>.json` : `{ "types": { "groups": { "label": "Groupes", "columns": { "name": "Nom" } }, "users": { "columns": { "email": "E-mail" } } } }`. `groups` est le nom de `groups.type.ts` ; `users` tient ce que vous demandez aux personnes, dont le nom propre est celui de la console. La chaîne de votre code reste la valeur par défaut, montrée dans une langue sans clé. `extension check` refuse la clé d'un type ou d'une colonne qui n'existe plus.

### Sur la ligne d'une personne

Votre extension peut dire ce qu'elle sait d'une personne, et donner des actions sur elle. Les deux s'affichent dans l'onglet **Extensions** de [sa ligne](../access.md#ce-que-les-extensions-savent-dune-personne) :

```ts
// access-link.action.ts
import { action, error } from "@neithly-com/sdk";

import { people } from "./people";

export default action(
  { en: "Create an access link", fr: "Créer un lien d'accès" },
  {
    on: people,
    allows: ["Whoever opens it enters the account and chooses a new password."],
    keeps: ["The current password, until the link is used."],
  },
  async ({ row, db }) => {
    if (row.blocked) throw error(409, "This account is blocked");
    return { status: "Link created, valid for 24 hours", copy: await createLink(db, row.id) };
  },
);
```

```ts
// password.hook.ts
import { hook } from "@neithly-com/sdk";

export default hook.personStatus(async ({ person, db }) => {
  const has = await hasPassword(db, person.id);
  return has
    ? { status: "Password set" }
    : { status: "No password", detail: "They cannot sign in yet." };
});
```

- `row` est la personne sous les noms de vos colonnes. Rien ne s'exécute quand sa ligne n'existe plus.
- `status` tient en quelques mots, `detail` est une phrase dessous. `copy` est une valeur à copier, comme un lien : elle est donnée une fois et gardée nulle part.
- `allows` et `keeps` disent ce que l'action ouvre et ce qui reste, une phrase chacun : elles vont dans l'avertissement montré avant de l'exécuter. Sans `allows`, l'outil affiche une alerte générale à la place.
- `throw error(409, "…")` refuse, et votre phrase est montrée. Toute autre erreur n'est que dans le journal de l'application.
- Un texte est une chaîne, ou `{ en, fr }` : ceux-ci viennent de l'application, pas de `locales/`. Un nom a 60 caractères au plus, une phrase 200, et `allows` et `keeps` 5 phrases chacun.
- Deux actions d'une extension ont deux noms : le nom en anglais est l'adresse de l'action.

### Supprimer les fichiers d'une personne supprimée

Un fichier que votre extension a enregistré pour une personne reste quand la personne est supprimée. Gardez une ligne par fichier, et supprimez les fichiers dont la ligne a perdu sa personne :

```ts
// receipts.table.ts
import { table } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";

import { people } from "./people";

export const receipts = table("receipts", {
  path: text().primaryKey(),
  person: people.link({ onDelete: "set null" }),
});
```

```ts
// remove-left.workflow.ts
import { files, workflow } from "@neithly-com/sdk";
import { eq, isNull } from "drizzle-orm";

import { receipts } from "./receipts.table";

export default workflow(
  "Remove the files of deleted people",
  { every: "hour" },
  async ({ db, step }) => {
    await step("Remove the files left behind", async () => {
      const left = await db.select().from(receipts).where(isNull(receipts.person));
      let failure: unknown;
      for (const { path } of left) {
        try {
          await files.remove(path);
          await db.delete(receipts).where(eq(receipts.path, path));
        } catch (error) {
          failure = error;
        }
      }
      if (failure) throw failure;
    });
  },
);
```

- Avec `onDelete: "set null"`, supprimer la personne, de quelque façon que ce soit, garde la ligne avec `person` vide. Sans cela, la ligne partirait avec la personne, et plus rien ne dirait quel fichier supprimer.
- Écrivez la ligne avant `files.save`, pour qu'aucun fichier n'existe sans ligne.
- Donnez à chaque fichier son propre chemin, jamais réutilisé, avec par exemple un identifiant aléatoire : `path` est la clé de la ligne, et `files.save` remplace un fichier du même nom.
- Le fichier ne part pas tout de suite : le workflow le supprime à son passage suivant, ici dans l'heure.
- Quand la suppression échoue, la ligne reste et un passage suivant réessaie. Les autres fichiers sont quand même supprimés, et l'exécution échoue, pour que la panne se voie.
- L'extension demande le service `files` et apporte un workflow : voir [Services du projet](extensions.md#services-du-projet) et [Workflows](extensions.md#workflows).

## Événements

Une extension envoie des événements, et les workflows du projet démarrent dessus ou les attendent.

```ts
// src/payment-received.event.ts
import { event } from "@neithly-com/sdk";
import { z } from "zod";

export default event("Payment received", { orderId: z.string(), amount: z.number() });
```

```ts
// src/webhook.route.ts
import { route } from "@neithly-com/sdk";
import { z } from "zod";

import paymentReceived from "./payment-received.event";

export default route.post(
  "/webhook",
  { access: "public", body: { orderId: z.string(), amount: z.number() } },
  async ({ body, emit }) => {
    await emit(paymentReceived, body);
    return { received: true };
  },
);
```

> Elle demande `"engines": { "neithly-studio": ">=2026.12.27" }`, et liste ses événements dans `permissions.events` : `["payment-received"]`.

- L'événement porte le nom de son fichier : `acme--stripe.payment-received` dans le projet. Son texte peut changer à tout moment.
- Le fichier dit tout le contenu de l'événement, et n'importe aucun autre fichier de l'extension, ni un paquet du projet. Il fait 50 Ko au plus.
- `emit` rend la main une fois l'événement enregistré, et lève une erreur s'il n'a pas pu l'être : envoyez-le en dernier, pour que l'appelant réessaie. Chaque appel lance les workflows une fois de plus.
- Dans une étape d'un workflow, l'événement d'un nœud est enregistré avec cette étape.
- Son contenu est gardé dans la base du projet : envoyez un identifiant plutôt qu'une fiche entière.
- Un événement ne change jamais d'une façon qui casse les workflows qui s'en servent. On peut ajouter un champ facultatif. Un champ retiré, renommé, d'un autre type ou devenu obligatoire est un nouvel événement, dans un nouveau fichier : sinon la mise à jour est refusée.
- Un événement que la nouvelle version n'envoie plus reste dans le projet, dans le dossier `kept/` du paquet, tant qu'un fichier de l'application s'en sert.
- L'application a besoin du moteur de workflows : l'installation le dit quand elle ne l'a pas.

Le code du projet l'importe depuis la liste de ses extensions :

```ts
import { stripePaymentReceivedEvent } from "#src/extensions";
```

## Workflows

Une extension apporte des workflows, que le moteur de l'application lance. Un workflow démarre sur un événement de l'extension, ou à une heure.

```ts
// src/thank-customer.workflow.ts
import { workflow } from "@neithly-com/sdk";

import paymentReceived from "./payment-received.event";
import { sendReceipt } from "./receipts";

export default workflow(
  "Thank the customer",
  { on: paymentReceived },
  async ({ input, step, sleep }) => {
    await step("Send the receipt", () => sendReceipt(input.orderId), { attempts: 3 });
    await sleep("7d");
  },
);
```

> Elle demande `"engines": { "neithly-studio": ">=2026.12.27" }`, et liste ses workflows dans `permissions.workflows` : `["thank-customer"]`.

- À la place de `on`, `{ every: "day at 8:00", timezone: "Europe/Paris" }` le démarre à une heure, en UTC sans `timezone`. Aussi `"minute"`, `"15 minutes"` (un diviseur de 60), `"hour"`, `"monday at 8:00"` et `"month on 1 at 8:00"`.
- Un workflow qui démarre à une heure démarre tout seul une fois l'application déployée : la fenêtre qui ajoute l'extension le dit.
- Après un redémarrage, le code repart du début et passe les étapes déjà faites. Ce qui agit à l'extérieur va dans une `step`, les [services du projet](extensions.md#services-du-projet) compris, et `db` aussi, qui lève une erreur ailleurs.
- Le travail d'une étape reçoit `idempotencyKey`, la même à chaque essai : donnez-la au service que vous appelez.
- Une étape est connue par son nom. Pour changer ce nom dans une nouvelle version, gardez l'ancienne clé à côté : `{ key: "send-the-receipt" }`.
- `extension check` compare avec la version d'avant, lue dans votre historique git : il dit quelles étapes ont changé de clé, et la `key` à garder.
- Vous n'écrivez aucune version : un run finit avec le code avec lequel il a démarré, même si l'extension est mise à jour entre-temps.
- Le fichier d'un workflow fait 100 Ko au plus.
- L'application a besoin du moteur de workflows : l'installation le dit quand elle ne l'a pas.

## Services du projet

Une extension demande au projet d'envoyer un e-mail ou de garder un fichier, sans savoir qui s'en charge. La personne qui l'installe choisit une fois pour toutes les extensions : une autre extension, ou son propre code.

> Une extension qui demande un service, ou qui y répond, a besoin de `"engines": { "neithly-studio": ">=2026.12.28" }`, et le nomme dans `permissions.asks` ou `permissions.answers`.

| Service  | Ce qu'il fait                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------- |
| `email`  | `send({ to, subject, text, html? })`                                                                     |
| `files`  | `save(chemin, contenu)`, `read(chemin)`, `link(chemin, { expires })` pour `7d` au plus, `remove(chemin)` |
| `notify` | `send({ to, text })`, par SMS ou notification : `to` est l'id d'une personne                             |
| `ai`     | `ask(question, { context, output })` : un texte, ou les champs de `output`                               |

```ts
// src/receipt.route.ts
import { email, files, route } from "@neithly-com/sdk";
import { z } from "zod";

import { pdfOf } from "./pdf";

export default route.post(
  "/orders/:id/receipt",
  { access: "key", body: { to: z.email() } },
  async ({ params, body }) => {
    await files.save(`receipts/${params.id}.pdf`, await pdfOf(params.id));
    const link = await files.link(`receipts/${params.id}.pdf`, { expires: "7d" });
    await email.send({ to: body.to, subject: "Your receipt", text: link });
    return { sent: true };
  },
);
```

- Quand personne ne répond, l'extension s'installe avec un avertissement, et chaque appel lève une erreur 503 de code `service_missing`. `email.available` le dit à l'avance, pour une extension qui peut s'en passer.
- Quand celui qui répond échoue, son erreur arrive dans votre code. Un appel qui se termine a réussi.
- Le projet autorise chaque service que votre extension demande, à l'ajout et quand une mise à jour en demande un de plus. Avant cet accord, un appel lève une erreur 503 de code `service_not_allowed`, et `available` vaut faux.
- Une extension ne voit que ses propres fichiers : deux d'entre elles peuvent garder `logo.png`. Dans le projet, `files` devient `projectFiles.of("acme--stripe")` : l'outil l'écrit, jamais vous.
- `files.read` lève une erreur 404, `file_missing`, pour un fichier absent. Un chemin ne contient pas de `..`.
- L'expéditeur d'un e-mail et le modèle qu'interroge `ai` sont le choix du projet.

Un fichier `*.answer.ts` répond à un service, avec toutes ses fonctions :

```ts
// src/smtp.answer.ts
import { email } from "@neithly-com/sdk";

import { transport } from "./transport";

export default email.answer({
  async send({ to, subject, text, html }, { settings }) {
    await transport(settings).sendMail({ from: settings.from, to, subject, text, html });
  },
});
```

| `answer` de | Fonctions, et ce que chacune reçoit                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `email`     | `send({ to, subject, text, html })`                                                                                                   |
| `files`     | `save({ path, content })`, `read({ path })` rend des octets ou `null`, `link({ path, seconds })` rend une adresse, `remove({ path })` |
| `notify`    | `send({ to, text })`                                                                                                                  |
| `ai`        | `ask({ question, context, output })` : `output` est un JSON Schema que la réponse doit suivre, ou rien pour un texte                  |

- Chaque fonction reçoit `settings`, `db` et `emit` après son entrée.
- Levez une erreur quand ce n'a pas pu être fait : ne rendez jamais la main comme si c'était le cas.
- Dans un projet, la même écriture va dans `src/email.answer.ts` de l'application, qui importe de `@repo/extension-sdk`.

## Apporter votre propre service

Quand les quatre services ne disent pas ce qu'il vous faut, apportez-en un : votre extension dit ce qui est demandé et ce qui revient, et le projet choisit qui s'en charge. Écrivez-le dans un fichier `*.service.ts`, et partagez-le depuis `public.ts` :

```ts
// src/payment.service.ts
import { service } from "@neithly-com/sdk";
import { z } from "zod";

export default service("Payments", {
  charge: {
    input: { amount: z.number(), label: z.string() },
    output: { id: z.string() },
  },
});
```

```ts
// public.ts
export { default as payment } from "./src/payment.service";
```

Une autre extension le demande comme ceux de l'outil ; la vôtre importe son propre fichier, `import payment from "./payment.service"` :

```ts
import { payment } from "#extensions/acme/payment";

const { id } = await payment.charge({ amount: 1200, label: "Order 42" });
```

Celui qui s'en charge écrit un `*.answer.ts` avec `export default payment.answer({ … })`, l'import de qui demande et les mêmes règles que ci-dessus. Le projet donne son accord et choisit qui répond aux mêmes endroits, où il lit « Payments » avec votre extension à côté.

> Une extension qui apporte un service a besoin de `"engines": { "neithly-studio": ">=2026.12.28" }`, et le nomme dans `permissions.services`.

- `public.ts` le partage sous le nom de son fichier : `bank-transfer.service.ts` donne `bankTransfer`.
- Le texte et les fonctions sont écrits dans ce fichier, qui n'importe que le SDK et `zod`.
- Importez-le par son nom dans chaque fichier qui s'en sert. `optional`, `import *` et `export … from` sont refusés pour un service : `payment.available` dit si quelqu'un répond.
- Une nouvelle version ne peut qu'ajouter des champs facultatifs. Pour tout le reste, apportez un autre service à côté.
- Dans un projet, il s'appelle `acme--payment.payment`, et son code y répond dans `src/acme--payment.payment.answer.ts`. L'outil écrit les deux. Une extension qui y répond met ce nom dans `permissions.answers`.

## Fournisseurs, services et la personne qui appelle

`signIn` dit comment les gens se connectent. Son nom est montré à qui installe l'extension, et le plan le garde en minuscules, `email-and-password` :

```ts
import { signIn } from "@neithly-com/sdk";

export default signIn("Email and password", async ({ request, settings, db }) => {
  // L'utilisateur sous la forme { id, roles? }, ou null si la requête n'est pas pour cette connexion.
  return request.headers.authorization === settings.token ? { id: "u1" } : null;
});
```

`roles(nom, handler)`, de la même forme, dit quel rôle a une personne (cœur Permissions seulement) ; `ref` et `set`, en options, répondent aux deux autres demandes de l'application.

`hook.beforeRequest` et `hook.personCreated` prennent une option avant le handler, `{ order: "first" | "last" }`, et `hook.nestModule(module, { order })` après le module. `check("Rules point to existing roles", async ({ read, list, problem }) => { … })` lit le projet et dit chaque défaut avec `problem`.

- `kind: "roles"` dit quel rôle a une personne (`roleOf`, et `setRole` pour en donner un). L'extension Permissions est celle qui le fait.
- `kind: "service"` prête un objet aux autres extensions, sous la clé de son dossier (`acme--payment`). Une extension le lit avec `context.use("acme--payment")`, et seulement si elle a déclaré cette extension dans `requires` ou `integrates`.
- `context.use` ne rend `undefined` que pour une extension qui n'est pas installée. Pour une extension installée mais non déclarée, ou dont le service a échoué, il lève une erreur, et l'application ne démarre pas tant qu'un service déclaré ne peut pas être construit : un droit ne s'ouvre jamais par une panne.
- `context.caller` est la personne qui a appelé la route qui a lancé l'exécution (`id` et `role`), en lecture seule. Il est vide pour un événement, une planification ou une exécution reprise.

## Fonctions d'une autre extension

Partagez les fonctions de votre extension dans un seul fichier à sa racine, `public.ts` ; le reste n'est pas accessible :

```ts
export { sendMail } from "./src/send";
```

Importez ce qu'une autre partage par son propriétaire et son nom, jamais comme le paquet `@owner/name` :

```ts
import { sendMail } from "#extensions/neithly-com/mail";
```

`npx neithly-studio extension add neithly-com/mail` récupère ses types et ses commentaires : votre éditeur la complète. Ils restent hors de git : après un clone, `npx neithly-studio extension add` seul les ramène tous, dans les versions d'où part `extension.json`. Avec un nom, la commande récupère la dernière version qui n'est pas un aperçu, et dit laquelle elle remplace : `build` demande ensuite au moins cette version. `--from <folder>` en lit une que vous n'avez pas encore publiée.

`build` écrit dans `extension.json` que vous en avez besoin, et à partir de quelle version : ajouter votre extension ajoute l'autre. Une extension dont vous pouvez vous passer se lit avec `optional`, qui rend `undefined` là où elle n'est pas installée :

```ts
import { optional } from "@neithly-com/sdk";

const mail = optional("#extensions/neithly-com/mail");
await mail?.sendMail({ to, subject, text });
```

- `check` nomme une extension absente du marketplace, et une fonction disparue ou changée dans la dernière version que la vôtre accepte. Sans réseau, il dit ce qu'il n'a pas comparé. `MARKETPLACE_URL` fait lire un autre index que celui du marketplace officiel.
- L'outil refuse de mettre à jour une extension vers une version sans une fonction qu'une autre utilise.
- Deux extensions ne peuvent pas s'importer l'une l'autre, même avec `optional` : mettez ce qu'elles partagent dans une troisième.
- Une extension lue avec `optional` ne s'importe nulle part ailleurs, pas même avec `import type` : votre code ne compilerait plus sans elle.
- Pour partager à nouveau ce qui vient d'une autre extension, nommez-le : `export { sendMail } from "#extensions/neithly-com/mail"`, jamais `export *`.
- Une fonction partagée ne reçoit ni les réglages ni la base de son extension : celui qui l'appelle les lui passe. Si elle a besoin de ses propres réglages, prêtez plutôt un service.
- `extension.json` garde les relations que vous écrivez à la main ; un import ajoute seulement la sienne. Retirez la ligne d'une extension que vous n'importez plus.

## Contrôles d'une extension

Un fichier `*.check.ts` exporte `defineCheck({ name, run })`. `run` reçoit le projet, qu'il peut seulement lire (`read(path)` et `list(prefix)` depuis la racine), et rend les problèmes qu'il trouve : `{ file, path?, message }`. L'outil ne l'exécute jamais. Les contrôles d'une branche le font, avec le code du projet et un temps limité, et les problèmes apparaissent dans la liste des problèmes du projet avec les autres.

## Prises

| `at`                   | Ce que ça fait                                                                                                                                                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.request@1`        | Une fonction avant chaque requête : elle peut répondre à la place de la route                                                                                                                                                                 |
| `nestjs.imports@1`     | Importe un module NestJS dans l'application                                                                                                                                                                                                   |
| `api.roles@1`          | Le rôle d'une personne : le fournisseur `roles` que les gardes interrogent                                                                                                                                                                    |
| `api.services@1`       | Un service prêté aux autres extensions : le fournisseur `service`                                                                                                                                                                             |
| `api.person-created@1` | Appelée quand l'application fait une personne, y compris après une suppression : effacer ce que l'extension gardait sous cet id, pour qu'une personne refaite ne reprenne rien. Si elle échoue, la personne n'est pas faite et l'appel échoue |
| `api.simulation@1`     | Répond à la simulation de Dev : pour un rôle et éventuellement une personne, dit ce qu'ils pourraient faire, avec les règles de l'extension ; elle lit, n'écrit jamais                                                                        |
| `api.person-status@1`  | Ce que l'extension sait d'une personne, pour sa ligne dans la console ; elle lit, n'écrit jamais                                                                                                                                              |
| `api.person-action@1`  | Une action sur une personne : `action(…)` la fait                                                                                                                                                                                             |

## Tester

| Fonction, dans `@neithly-com/sdk/testing`  | Appelle                                     |
| ------------------------------------------ | ------------------------------------------- |
| `callRoute(route, request, context)`       | Une route, avec ses contrôles, sans serveur |
| `authenticate(provider, headers, context)` | Un fournisseur : qui appelle                |
| `callHook(hook, request, context)`         | Une prise sur `api.request@1`               |
| `callAction(action, id, context)`          | Une action, sur la personne `id`            |
| `testExtension(extension, options)`        | Les routes d'une extension entière          |

`callRoute` et les autres prennent `answers` dans leur contexte, comme `[email.answer({ send })]` : sans lui, personne ne répond dans un test.

Le README du paquet, `packages/extension-sdk/README.md`, contient les exemples.
