# Recettes de code

De courtes recettes pour quand vous écrivez le code vous-même.

## Un workflow en code

```ts
@Workflow({
  slug: "ship-order",
  trigger: { type: "event", event: orderPaid.name },
  input: orderPaid.schema,
})
export class ShipOrder {
  async run(input: z.output<typeof orderPaid.schema>) {
    await this.label(input.orderId);
    await sleep("1h", { key: "coolDown" });
    return waitFor(orderDelivered, { match: { orderId: input.orderId }, timeout: "7d" });
  }

  @Step({ attempts: 3, backoff: "1s" })
  async label(orderId: number) {
    return print(orderId, stepInfo().idempotencyKey);
  }
}
```

`packages/workflow/README.md`, dans votre projet, documente chaque nœud.

## Appeler une autre application

Les applications d'un projet s'appellent en HTTP, avec un secret qu'elles partagent, `APPS_SECRET`.
Cela marche sur un serveur comme sur plusieurs, que l'application appelée soit connectée à l'outil
ou non.

```ts
// In the application that calls: at the address of APP_URL_NOTIFICATIONS, with the secret.
const response = await callApp("notifications", "/messages", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ team: "ops", text: "Order shipped" }),
});

// In the application called: only the applications of the project reach this route.
@Post("messages")
@ForApps()
send(@Body() body: Message) { … }
```

`callApp` et `ForApps` sont dans `apps/<app>/src/apps`. Un appel sans le bon secret reçoit un 401.
Le secret voyage dans l'en-tête `x-apps-secret`, qui n'est jamais journalisé.

| Où         | Qui règle `APPS_SECRET` et `APP_URL_<ID>`                                                |
| ---------- | ---------------------------------------------------------------------------------------- |
| Local      | `pnpm bootstrap`, dans le `.env` de chaque application                                   |
| Dev        | L'outil, à chaque déploiement                                                            |
| Staging    | Vous : le même secret dans chaque application, `openssl rand -hex 32`, et chaque adresse |
| Production | Vous, comme pour Staging, avec un secret à lui                                           |

`APP_URL_<ID>` est l'identifiant de l'application en majuscules, un tiret devenant `_` :
`billing-api` lit `APP_URL_BILLING_API`.

## Qui peut appeler une route

Une route qu'un workflow sert est publique tant que vous ne la protégez pas : choisissez
**Protégée par la clé** dans son **Accès** ([qui peut appeler une route](access.md)). Dans le code, c'est
`@ForKey()` sur la méthode du contrôleur qui lance le workflow. Une route protégée ne répond qu'à un appelant qui envoie la clé de
l'API dans l'en-tête `x-api-key`, et refuse les autres par un 401. La clé est `API_KEY` : donnez-la
à ceux qui appellent, et gardez-la à part de `ADMIN_API_KEY`, que seul l'outil utilise. Sans
`API_KEY`, une route protégée refuse tous les appels. L'OpenAPI de l'API dit quelles routes
demandent la clé. Une route peut aussi demander un [utilisateur connecté](access.md).

Une route écrite à la main dans un workflow a aussi besoin de sa méthode dans le contrôleur de
l'application : sans elle, l'application répond 404, et le panneau Problèmes le signale.

`/docs` ne peut pas lire dans une telle méthode ce qu'elle répond : déclarez-le là. Ici `Order` est
un schéma à vous, et la réponse est vérifiée contre lui, ses autres champs laissés de côté :

```ts
const orderResponse = z.object({ id: z.uuid(), total: z.number() }).meta({ id: "Order" });

@Get(":id")
@SerializeOptions({ schema: orderResponse })
@ApiOkResponse({ standardSchema: orderResponse })
readOrder(@Param("id") id: string) { … }
```

Un `@Post` répond 201 : utilisez-y `@ApiCreatedResponse`. `SerializeOptions` vient de
`@nestjs/common`, les deux autres de `@nestjs/swagger`.

| Où                    | Qui règle `API_KEY` et les secrets qu'un module génère                                      |
| --------------------- | ------------------------------------------------------------------------------------------- |
| Local                 | `pnpm bootstrap`, dans le `.env` de chaque application                                      |
| Dev                   | L'outil, à chaque déploiement                                                               |
| Staging et Production | Vous, là où l'application est hébergée : `openssl rand -hex 32` pour chacun, puis gardez-le |

Un module peut demander un secret que personne n'a à choisir, comme `BASIC_AUTH_SECRET`, qui signe
les jetons de Basic Auth. Il garde la même valeur d'un démarrage à l'autre : les personnes restent
connectées.

**Envoyer la requête**, dans le mode test, donne à une route protégée la clé de l'application : vous
n'avez rien à copier.

## Les tests d'un workflow

Le générateur écrit un test à côté de chaque workflow, `<workflow>.workflow.test.ts` : il démarre
l'application et vérifie que le workflow est enregistré, qu'une route refuse une entrée invalide (un
champ obligatoire absent, un paramètre de chemin qui n'est pas ce qu'il dit) et, pour une route
protégée, qu'un appel sans la clé est refusé. Il n'exécute jamais les étapes : elles demandent des
lignes et des services que vous seul savez fabriquer, donc ce que fait un workflow, c'est à vous de
le tester, dans ce même fichier. Un test que vous écrivez reste : générer à nouveau fusionne vos
changements avec ceux du générateur, et garde les vôtres.

Lancez-les avec `pnpm turbo run test`.

## Avant de pousser

```bash
pnpm format:check
pnpm turbo run lint typecheck test build
```

Le dépôt de départ a un workflow GitHub qui lance les mêmes vérifications. L’outil écrit et commite
son `pnpm-lock.yaml`, dont ce workflow et l’image Docker de chaque application ont besoin.

`pnpm db:seed` écrit les données d’exemple de `packages/db/src/seed.ts` dans votre base tant que ses
tables sont vides ; `pnpm db:seed --reset` vide d’abord toutes les tables, jamais avec `NODE_ENV=production`.

## Journaux et traces

Chaque API écrit une ligne de JSON par journal, avec l'identifiant de sa trace. Pour envoyer traces et
journaux à un collecteur OpenTelemetry, réglez `OTEL_EXPORTER_OTLP_ENDPOINT` dans son `.env`.

## Quitter l'outil

Gardez le dépôt et supprimez le projet dans l'outil. Rien dans vos applications ne l'appelle. L'API
d'administration, dans `apps/<app>/src/admin`, reste fermée sans `ADMIN_API_KEY` ; vous pouvez la
supprimer.
