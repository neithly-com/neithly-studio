# Code recipes

Short recipes for when you write the code yourself.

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

A route that a workflow answers is public until you protect it: choose **Protected by the key** in its **Access** ([who may call a route](access.md)). In the code, that is `@ForKey()` on the method of the controller that runs the workflow.
A protected route answers only a caller that sends the key of the API in the `x-api-key` header, and
refuses the others with a 401. The key is `API_KEY`: give it to those who call, and keep it apart
from `ADMIN_API_KEY`, which only the tool uses. Without `API_KEY`, a protected route refuses every
call. The OpenAPI of the API says which routes need the key. A route can also ask for a
[signed-in user](access.md).

A route written by hand in a workflow also needs its method in the application's controller: without
it, the application answers 404, and the Problems panel warns of it.

`/docs` cannot read from such a method what it answers: declare it there. Here `Order` is a schema
of yours, and the answer is checked against it, its other fields left out:

```ts
const orderResponse = z.object({ id: z.uuid(), total: z.number() }).meta({ id: "Order" });

@Get(":id")
@SerializeOptions({ schema: orderResponse })
@ApiOkResponse({ standardSchema: orderResponse })
readOrder(@Param("id") id: string) { … }
```

A `@Post` answers 201: use `@ApiCreatedResponse` there. `SerializeOptions` comes from
`@nestjs/common`, the two others from `@nestjs/swagger`.

| Where                  | Who sets `API_KEY` and the secrets a module generates                               |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Local                  | `pnpm bootstrap`, in the `.env` of each application                                 |
| Dev                    | The tool, at each deploy                                                            |
| Staging and Production | You, where the application is hosted: `openssl rand -hex 32` for each, then keep it |

A module may need a secret of its own that nobody has to choose, such as `BASIC_AUTH_SECRET`, which
signs the tokens of Basic Auth. It keeps the same value from one start to the next, so people stay
signed in.

**Send the request**, in the test mode, gives a protected route the key of the application: you have
nothing to copy.

## The tests of a workflow

The generator writes a test beside each workflow, `<workflow>.workflow.test.ts`: it starts the app and
checks that the workflow is registered, that a route refuses an input that is not valid (a required
field left out, a path parameter that is not what it says) and, for a protected route, that a call
without the key is refused. It never runs the steps: they need rows and services only you know how to
make, so what a workflow does is yours to test, in the same file. A test you write stays: generating
again merges your changes with the generator's, and keeps yours.

Run them with `pnpm turbo run test`.

## Before you push

```bash
pnpm format:check
pnpm turbo run lint typecheck test build
```

The starter repository has a GitHub workflow that runs the same checks. The tool writes and commits
its `pnpm-lock.yaml`, which that workflow and the Docker image of each application need.

`pnpm db:seed` writes the sample data of `packages/db/src/seed.ts` in your database while its tables
are empty; `pnpm db:seed --reset` empties every table first, never under `NODE_ENV=production`.

## Logs and traces

Each API writes one line of JSON per log, with the identifier of its trace. To send traces and logs
to an OpenTelemetry collector, set `OTEL_EXPORTER_OTLP_ENDPOINT` in its `.env`.

## Leaving the tool

Keep the repository and delete the project in the tool. Nothing in your applications calls it. The
admin API, in `apps/<app>/src/admin`, stays closed without an `ADMIN_API_KEY`; you can delete it.
