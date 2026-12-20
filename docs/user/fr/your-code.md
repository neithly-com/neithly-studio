# Travailler soi-même sur le code

Un projet est un monorepo TypeScript comme un autre. L'outil le lit, et n'a jamais besoin d'être
celui qui l'a écrit.

## Le lancer

Il vous faut Node 26, pnpm 12 et Docker.

```bash
pnpm install
pnpm bootstrap
pnpm dev
```

`pnpm bootstrap` écrit les fichiers `.env` avec leurs propres mots de passe, démarre PostgreSQL et
Valkey dans Docker et applique les migrations. Relancez-le quand vous voulez : il garde ce qui
existe. Les autres jours, `pnpm infra:up` puis `pnpm dev` suffisent.

PostgreSQL utilise le port 5432 et Valkey le 6379 : lancez `pnpm infra:down` dans un projet avant
d'en démarrer un autre.

Chaque API sert sa documentation OpenAPI sur `/docs`.

## Où sont les choses

| Dossier             | Contenu                                                          |
| ------------------- | ---------------------------------------------------------------- |
| `apps/<app>`        | Les applications : un dossier par module, avec ses workflows     |
| `packages/db`       | Les tables (`src/tables`), leurs migrations, les données de base |
| `packages/workflow` | Le moteur de workflows                                           |
| `packages/<module>` | Ce que plusieurs API partagent                                   |

## Conventions

L'outil reconnaît un élément à la fin du nom de son fichier : `.workflow.ts`, `.function.ts`,
`.event.ts`, `.table.ts`. Un workflow, une fonction ou un événement doit aussi être déclaré dans un
`*.module.ts`, et une table exportée par `packages/db/src/schema.ts`. L'éditeur le fait pour ce
qu'il crée, et le panneau Problèmes signale ce qui manque.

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

## Avant de pousser

```bash
pnpm format:check
pnpm turbo run lint typecheck test build
```

Le dépôt de départ a un workflow GitHub qui lance les mêmes vérifications.

## Journaux et traces

Chaque API écrit une ligne de JSON par journal, avec l'identifiant de sa trace. Pour envoyer traces et
journaux à un collecteur OpenTelemetry, réglez `OTEL_EXPORTER_OTLP_ENDPOINT` dans son `.env`.

## Quitter l'outil

Gardez le dépôt et supprimez le projet dans l'outil. Rien dans vos applications ne l'appelle. L'API
d'administration, dans `apps/<app>/src/admin`, reste fermée sans `ADMIN_API_KEY` ; vous pouvez la
supprimer.
