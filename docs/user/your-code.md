# Working on the code yourself

A project is a TypeScript monorepo like any other. The tool reads it, and never needs to be the one
who wrote it.

## Run it

You need Node 26, pnpm 12 and Docker.

```bash
pnpm install
pnpm bootstrap
pnpm dev
```

`pnpm bootstrap` writes the `.env` files with passwords of their own, starts PostgreSQL and Valkey in
Docker and applies the migrations. Run it again at any time: it keeps what exists. The other days,
`pnpm infra:up` then `pnpm dev` are enough.

PostgreSQL uses port 5432 and Valkey 6379: run `pnpm infra:down` in one project before starting
another.

Each API serves its OpenAPI documentation at `/docs`.

## Where things are

| Folder              | Content                                                   |
| ------------------- | --------------------------------------------------------- |
| `apps/<app>`        | The applications: a folder per module, with its workflows |
| `packages/db`       | The tables (`src/tables`), their migrations, the seed     |
| `packages/workflow` | The workflow engine                                       |
| `packages/<module>` | What several APIs share                                   |

## Conventions

The tool knows an element by the end of its file name: `.workflow.ts`, `.function.ts`, `.event.ts`,
`.table.ts`. A workflow, a function or an event must also be declared in a `*.module.ts`, and a table
exported by `packages/db/src/schema.ts`. The editor does it for what it creates, and the Problems
panel points out what is missing.

## A workflow in code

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

`packages/workflow/README.md`, in your project, documents every part.

## Calling another application

The applications of a project call each other over HTTP, with a secret they share, `APPS_SECRET`.
It works on one server or across several, and whether the application called is connected to the
tool or not.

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

`callApp` and `ForApps` are in `apps/<app>/src/apps`. A call without the right secret gets a 401.
The secret travels in the `x-apps-secret` header, which is never logged.

| Where      | Who sets `APPS_SECRET` and `APP_URL_<ID>`                                           |
| ---------- | ----------------------------------------------------------------------------------- |
| Local      | `pnpm bootstrap`, in the `.env` of each application                                 |
| Dev        | The tool, at each deploy                                                            |
| Staging    | You: the same secret in every application, `openssl rand -hex 32`, and each address |
| Production | You, as for Staging, with a secret of its own                                       |

`APP_URL_<ID>` is the identifier of the application in capitals, a dash becoming `_`:
`billing-api` reads `APP_URL_BILLING_API`.

## Who can call a route

A route that a workflow answers is public until you protect it: write `access: "key"` in its route.
A protected route answers only a caller that sends the key of the API in the `x-api-key` header, and
refuses the others with a 401. The key is `API_KEY` in the `.env` of the application: give it to
those who call, and keep it apart from `ADMIN_API_KEY`, which only the tool uses. Without `API_KEY`,
a protected route refuses every call. The OpenAPI of the API says which routes need the key.

## Before you push

```bash
pnpm format:check
pnpm turbo run lint typecheck test build
```

The starter repository has a GitHub workflow that runs the same checks.

## Logs and traces

Each API writes one line of JSON per log, with the identifier of its trace. To send traces and logs
to an OpenTelemetry collector, set `OTEL_EXPORTER_OTLP_ENDPOINT` in its `.env`.

## Leaving the tool

Keep the repository and delete the project in the tool. Nothing in your applications calls it. The
admin API, in `apps/<app>/src/admin`, stays closed without an `ADMIN_API_KEY`; you can delete it.
