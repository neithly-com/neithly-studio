# Extension SDK

What an extension is written with: `@neithly-com/sdk`, under the MIT license (`@repo/extension-sdk` is the same, by the name it has in a project). `extension.ts` is the only file required; each contribution is in a file found by the end of its name, exported by default.

## Contributions

| Function          | File            | Adds                                                                                                                                           |
| ----------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineExtension` | `extension.ts`  | The extension: `id`, `name`, `version`                                                                                                         |
| `defineRoute`     | `*.route.ts`    | A route                                                                                                                                        |
| `defineProvider`  | `*.provider.ts` | A way to sign users in (`kind: "auth"`), the role of a person (`kind: "roles"`), or a service lent to the other extensions (`kind: "service"`) |
| `defineNode`      | `*.node.ts`     | A node of the editor                                                                                                                           |
| `defineTable`     | `*.table.ts`    | A table                                                                                                                                        |
| `defineHook`      | `*.hook.ts`     | Code plugged into a hook point                                                                                                                 |
| `defineCheck`     | `*.check.ts`    | A check of the rules the extension keeps in the project, run with the checks of the project and shown with its problems                        |
| `privateColumn`   |                 | A column the console hides by default                                                                                                          |

## npm packages

The `dependencies` of your `package.json` are the packages your code needs in a project: `"nodemailer": "^7.0.0"`. `build` writes them in the plans, and an install adds them to the project, which keeps its own version of a package it already has. Write the versions as `^7.0.0`, `~7.1.0` or `7.1.2`. What only you use, the SDK included, stays in `devDependencies`.

## Settings asked at install

| Function                            | Asks for                                     |
| ----------------------------------- | -------------------------------------------- |
| `setting.boolean()`                 | Yes or no. May change which files are copied |
| `setting.choice([...])`             | One of a list. Same                          |
| `setting.string({ env })`           | A text, in the variable `env`                |
| `setting.number({ env })`           | A number, in the variable `env`              |
| `setting.secret({ env, generate })` | A secret, in the variable `env`              |

`target(kind)`, in `include`, copies files only into applications of that kind.

## Fields of a route

| Field        | Effect                                                  |
| ------------ | ------------------------------------------------------- |
| `method`     | `GET`, `POST`, `PUT`, `PATCH` or `DELETE`               |
| `path`       | The path, starting with `/`                             |
| `summary`    | One line, shown in the console and the OpenAPI document |
| `access`     | `public`, `key`, `user` or `{ role }`                   |
| `input`      | Zod schemas of `body`, `query`, `params`, `headers`     |
| `output`     | The body of each answer by status                       |
| `rateLimit`  | `{ requests, seconds }` by caller address, then a 429   |
| `enabled`    | Mounts the route only when the settings say so          |
| `middleware` | Run in order before `handle`                            |
| `handle`     | Answers `{ status, body, headers }`                     |

## Short functions

The same extension, in functions that say their name first and give the editor the types. They make what the functions above make, which still work.

> An extension that uses them needs Neithly Studio 2026.12.26 or later: `extension build` writes it in `extension.json`.

| Function                                          | Import from              | Same as                                                                             |
| ------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------- |
| `route.get`, `.post`, `.put`, `.patch`, `.delete` | `@neithly-com/sdk`       | `defineRoute`                                                                       |
| `node(name, options, handler)`                    | `@neithly-com/sdk`       | `defineNode`                                                                        |
| `signIn(name, handler)`                           | `@neithly-com/sdk`       | `defineProvider({ kind: "auth" })`: who is calling, or `null`                       |
| `hook.beforeRequest`, `.personCreated`            | `@neithly-com/sdk`       | `defineHook` at `api.request@1`, `api.person-created@1`                             |
| `hook.nestModule(module)`                         | `@neithly-com/sdk`       | `defineHook` at `nestjs.imports@1`                                                  |
| `hook.personStatus(handler)`                      | `@neithly-com/sdk`       | `defineHook` at `api.person-status@1`                                               |
| `action(name, { on }, handler)`                   | `@neithly-com/sdk`       | An action on a person, in a `*.action.ts` file: see below                           |
| `check(name, handler)`                            | `@neithly-com/sdk`       | `defineCheck`: the handler says each fault with `problem(file, message, path?)`     |
| `field(name, schema)`                             | `@neithly-com/sdk`       | A field of a node, and its name                                                     |
| `table(name, columns)`                            | `@neithly-com/sdk/table` | `defineTable`                                                                       |
| `secret(column)`                                  | `@neithly-com/sdk/table` | `privateColumn`                                                                     |
| `event(name, content)`                            | `@neithly-com/sdk`       | An event, in a `*.event.ts` file: see below                                         |
| `workflow(name, { on }, handler)`                 | `@neithly-com/sdk`       | A workflow, in a `*.workflow.ts` file: see below                                    |
| `toggle(name)`, `choice(name, [...])`             | `@neithly-com/sdk`       | `setting.boolean`, `setting.choice`                                                 |
| `text(name)`, `number(name)`, `generated(name)`   | `@neithly-com/sdk`       | `setting.string`, `setting.number`, `setting.secret`; the variable is named for you |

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

- The handler is given `body`, `query`, `params`, `headers`, `request`, `user`, `settings`, `db` and `error`. That of a node is given `input`, `caller`, `settings` and `db`. Both are given `emit`.
- `throw error(status, message, { code })` answers `{ statusCode, error, message, code }`, the form of the errors of the project plus a `code` that stays when the message changes. Without `code`, it is that of the status: `not_found`. The refusals of the tool have one too: `invalid_input` (400, with `issues`), `sign_in_required`, `api_key_required` (401), `role_required` (403), `too_many_requests` (429).
- The routes of an extension follow the project: under its global prefix (`/api/orders` where the project serves everything under `/api`), behind the guards and the interceptors it gave to all its routes, and listed at their real address in the document of the API. A guard of the project reads who a route lets in on its handler: `Reflect.getMetadata(EXTENSION_ROUTE, context.getHandler())` (from `@repo/extension-sdk/nestjs`) gives `{ extension, method, path, access }`. A guard or an interceptor scoped to the request (`Scope.REQUEST`) stops the application from starting when an extension has routes. The pipes and the filters of the project do not apply to them.
- What the route gives back is checked and cut to `output`. `status` changes its status, 200 without it.
- `return reply(status, body, headers)` answers with another status, 200 to 399, or with headers. Its body is cut to `output` too.
- `errors` lists the statuses it throws, for the OpenAPI document.
- An extension may be added with a base address (`/billing`): all its routes answer under it, after the prefix of the project, and an update keeps it. A route on `/` answers at the base address itself.
- `/health`, `/swagger` and `/docs` (`/swagger-json` and the like included), `/admin/v1` and any other version, and all that is below them are reserved: the project answers there itself. `extension check` refuses a route on one of them, and so do the add, an update, and a base address or a path that would put it there.
- `table("users", …)` is `basic_auth_users` in the project: the name of the extension is put before it at install. A column marked `secret` is named in `secretColumns` of `extension.json` by `extension build`: the tool shows it to nobody.
- The enums, the indexes and the named `unique` of a table file take the same prefix: `pgEnum("status", …)` is `basic_auth_status`. With `defineTable`, write it yourself: `check` asks for it.
- The project exports each table under a name of its own, `export default` included: `users` of Basic Auth is `basicAuthUsers` in `@repo/db`. Your code keeps importing `users` from its file. Write a `pgEnum` in a `*.table.ts` file and export it, or the migration does not make it.
- When the project has a table of that name already, the window says so before it writes anything: give the table of the extension another name there.
- The texts are written in the code, in English, or in the language `language: "fr"` of `extension.ts` says. `locales/<language>.json` translates them, by the text itself: `{ "Hash a password": "Hacher un mot de passe" }`. A text with no translation is shown in English, else as you wrote it. `extension check` names a translation that nothing says any more.
- The sentence of its card is translated the same way, by the key `extension.description` of `locales/<language>.json`: `{ "extension": { "description": "Garde les équipes." } }`. `build` writes the translations as `descriptions` in `extension.json`, and the card shows the one of the language of the console, else `description`. The name of an extension is never translated.
- A node without `category` is listed under the name of the extension.
- `settings` takes its types from `neithly.d.ts`, a file beside `extension.ts` that stays with the author: it is not copied into the projects.
- A route written for `user` keeps asking for a user: opened to a key instead when it is installed, it answers 401.
- `settings` also holds what is kept in a variable. A variable that is missing, or a secret shorter than asked, fails the call that reads it.
- `access` is `public`, `key` or `user`, never a role: you cannot know the roles of a project. Whoever installs the extension can ask for one, route by route.

## Tables of the project

An extension can work on tables the project already has, such as its customers, instead of a table of its own. It asks for columns by its own names:

```ts
// people.ts
import { column, users } from "@neithly-com/sdk/table";
import { boolean, text } from "drizzle-orm/pg-core";

export const people = users.with({
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column("Blocked account", boolean(), { optional: true }),
});
```

- The person who adds the extension says which table holds the people, and which column answers each request. A missing column or table can be created then.
- A new column is always optional in the database: the table may have rows. A value can therefore be `null`.
- `people.find(db, { email })`, `people.list(db, { where, limit })` and `people.update(db, id, values)` read and write with your names. `people.has("blocked")` says whether an optional column was matched.
- `blocked` has a meaning: the project refuses whoever it is true of, on its routes and on those of the extensions. Your sign-in gives the `id` of a row of that table; an id with no row is refused with a 401.
- `people.link()` is the column of a table of yours that points at a person: its rows go with the person.
- `tableType("Groups", { unique: true, columns: { … } })`, alone in `groups.type.ts`, brings a type of your own. `unique: false` lets several tables have it.
- `tableType("Memberships", { unique: true, optional: true, columns: { … } })` is a type a project may have no table of. Adding the extension does not ask for one; give the type to a table later, in the form of that table. Its code reads `memberships.table()`, which gives the rows or `undefined` while no table has the type, and does not compile until it handles that. Nothing points at it: `link()` to such a type is refused when you build the extension. `optional` goes only with `unique: true`.
- The answers are in `packages/db/src/table-types.ts` of the project. Removing the extension takes them out and leaves the columns.
- The labels of a type and of its columns are translated by keys of `locales/<language>.json`: `{ "types": { "groups": { "label": "Groupes", "columns": { "name": "Nom" } }, "users": { "columns": { "email": "E-mail" } } } }`. `groups` is the name of `groups.type.ts`; `users` holds what you ask of the people, whose own name is the console's. The string in your code stays the default, shown in a language with no key. `extension check` refuses a key of a type or a column that is gone.

### On the row of a person

Your extension can say what it knows of a person, and give actions on them. Both show in the **Extensions** tab of [their row](../access.md#what-the-extensions-know-of-a-person):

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

- `row` is the person by the names of your columns. Nothing runs when their row is gone.
- `status` is a few words, `detail` a sentence under it. `copy` is a value to copy, such as a link: it is given once and kept nowhere.
- `allows` and `keeps` say what the action opens and what stays, a sentence each: they go in the warning shown before it runs. With no `allows`, the tool shows a general warning in its place.
- `throw error(409, "…")` refuses, and your sentence is shown. Any other error is in the log of the application only.
- A text is a string, or `{ en, fr }`: these come from the application, not from `locales/`. A name has 60 characters at most, a sentence 200, and `allows` and `keeps` 5 sentences each.
- Two actions of an extension have two names: the name in English is the address of the action.

### Removing the files of a deleted person

A file your extension saved for a person stays when the person is deleted. Keep one row per file, and remove the files whose row has lost its person:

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

- With `onDelete: "set null"`, deleting the person, however it is done, keeps the row with `person` empty. Without it, the row would go with the person, and nothing would say which file to remove.
- Write the row before `files.save`, so that no file exists without a row.
- Give each file a path of its own, never used again, such as one with a random id: `path` is the key of the row, and `files.save` replaces a file of the same name.
- The file does not go at once: the workflow removes it at its next run, here within the hour.
- When removing fails, the row stays and a later run tries again. The other files are still removed, and the run fails, so the failure shows.
- The extension asks for the `files` service and brings a workflow: see [Services of the project](extensions.md#services-of-the-project) and [Workflows](extensions.md#workflows).

## Events

An extension sends events, and the workflows of the project start on them or wait for them.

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

> It needs `"engines": { "neithly-studio": ">=2026.12.27" }`, and lists its events in `permissions.events`: `["payment-received"]`.

- The event is named by its file: `acme--stripe.payment-received` in the project. Its text can change at any time.
- The file says the whole content of the event, and imports no other file of the extension, nor a package of the project. It is 50 KB at most.
- `emit` returns once the event is recorded, and throws when it could not be: send it last, so that the caller tries again. Each call starts the workflows once more.
- In a step of a workflow, the event of a node is recorded with that step.
- Its content is kept in the database of the project: send an id rather than a whole record.
- An event never changes in a way that breaks the workflows on it. An optional field may be added. A field removed, renamed, of another type or newly required is a new event, in a new file: the update is refused otherwise.
- An event the new version no longer sends stays in the project, in the `kept/` folder of the package, as long as a file of the application uses it.
- The application needs the workflow engine: the install says so when it has none.

The code of the project imports it from the list of its extensions:

```ts
import { stripePaymentReceivedEvent } from "#src/extensions";
```

## Workflows

An extension brings workflows, which the engine of the application runs. One starts on an event of the extension, or at a time.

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

> It needs `"engines": { "neithly-studio": ">=2026.12.27" }`, and lists its workflows in `permissions.workflows`: `["thank-customer"]`.

- In place of `on`, `{ every: "day at 8:00", timezone: "Europe/Paris" }` starts it at a time, in UTC without `timezone`. Also `"minute"`, `"15 minutes"` (a divisor of 60), `"hour"`, `"monday at 8:00"` and `"month on 1 at 8:00"`.
- A workflow that starts at a time starts by itself once the application is deployed: the window that adds the extension says so.
- After a restart, the code runs again from the top and passes the steps already done. What acts on the outside goes in a `step`, the [services of the project](extensions.md#services-of-the-project) included, and so does `db`, which throws elsewhere.
- The work of a step receives `idempotencyKey`, the same at each attempt: give it to the service you call.
- A step is known by its name. To change that name in a new version, keep the former key beside it: `{ key: "send-the-receipt" }`.
- `extension check` compares with the version before, read in your git history: it says which steps changed key, and the `key` to keep.
- You write no version: a run ends with the code it started with, even when the extension is updated in the meantime.
- The file of a workflow is 100 KB at most.
- The application needs the workflow engine: the install says so when it has none.

## Services of the project

An extension asks the project to send an e-mail or to keep a file, without knowing who does it. Whoever installs it chooses, once for every extension: another extension, or their own code.

> An extension that asks for a service, or answers one, needs `"engines": { "neithly-studio": ">=2026.12.28" }`, and names it in `permissions.asks` or `permissions.answers`.

| Service  | What it does                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------- |
| `email`  | `send({ to, subject, text, html? })`                                                            |
| `files`  | `save(path, content)`, `read(path)`, `link(path, { expires })` for `7d` at most, `remove(path)` |
| `notify` | `send({ to, text })`, by SMS or push: `to` is the id of a person                                |
| `ai`     | `ask(question, { context, output })`: a text, or the fields of `output`                         |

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

- When nobody answers, the extension installs with a warning, and each call throws a 503 whose code is `service_missing`. `email.available` tells it beforehand, for an extension that can do without.
- When who answers fails, their error reaches your code. A call that returns has succeeded.
- The project agrees to each service your extension asks for, as it is added and when an update asks for one more. Until then a call throws a 503 whose code is `service_not_allowed`, and `available` is false.
- An extension sees its own files only: two of them may save `logo.png`. In the project, `files` becomes `projectFiles.of("acme--stripe")`: the tool writes it, you never do.
- `files.read` throws a 404, `file_missing`, for a file that is not there. A path has no `..`.
- The sender of an e-mail, and the model `ai` asks, are the choice of the project.

A `*.answer.ts` file answers a service, with all its functions:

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

| `answer` of | Functions, and what each is given                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `email`     | `send({ to, subject, text, html })`                                                                                               |
| `files`     | `save({ path, content })`, `read({ path })` gives bytes or `null`, `link({ path, seconds })` gives an address, `remove({ path })` |
| `notify`    | `send({ to, text })`                                                                                                              |
| `ai`        | `ask({ question, context, output })`: `output` is a JSON Schema the reply has to match, or nothing for a text                     |

- Each function is given `settings`, `db` and `emit` after its input.
- Throw when it could not be done: never return as if it had.
- In a project, the same writing goes in `src/email.answer.ts` of the application, which imports from `@repo/extension-sdk`.

## Bring a service of your own

When the four services do not say what you need, bring one: your extension says what is asked and what comes back, and the project chooses who does it. Write it in a `*.service.ts`, and share it from `public.ts`:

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

Another extension asks for it as for those of the tool; yours imports its own file, `import payment from "./payment.service"`:

```ts
import { payment } from "#extensions/acme/payment";

const { id } = await payment.charge({ amount: 1200, label: "Order 42" });
```

Whoever does it writes a `*.answer.ts` with `export default payment.answer({ … })`, the import of whoever asks and the same rules as above. The project agrees to it and chooses who answers in the same places, where it reads "Payments" with your extension beside it.

> An extension that brings a service needs `"engines": { "neithly-studio": ">=2026.12.28" }`, and names it in `permissions.services`.

- `public.ts` shares it under the name of its file: `bank-transfer.service.ts` is `bankTransfer`.
- The text and the functions are written in that file, which imports only the SDK and `zod`.
- Import it by name in each file that uses it. `optional`, `import *` and `export … from` are refused for a service: `payment.available` tells whether someone answers.
- A new version may only add optional fields. For anything else, bring another service beside it.
- In a project, it is called `acme--payment.payment`, and its code answers in `src/acme--payment.payment.answer.ts`. The tool writes both. An extension that answers it lists that name in `permissions.answers`.

## Providers, services and the person who calls

`signIn` says how people sign in. Its name is shown to whoever installs the extension, and the plan keeps it in lower case, `email-and-password`:

```ts
import { signIn } from "@neithly-com/sdk";

export default signIn("Email and password", async ({ request, settings, db }) => {
  // The user as { id, roles? }, or null when the request is not for this sign-in.
  return request.headers.authorization === settings.token ? { id: "u1" } : null;
});
```

`roles(name, handler)`, in the same form, answers which role a person has (Permissions core only); `ref` and `set`, as options, answer the other two things the application asks it.

`hook.beforeRequest` and `hook.personCreated` take an option before the handler, `{ order: "first" | "last" }`, and `hook.nestModule(module, { order })` after the module. `check("Rules point to existing roles", async ({ read, list, problem }) => { … })` reads the project and says each fault with `problem`.

- `kind: "roles"` answers which role a person has (`roleOf`, and `setRole` to give one). The Permissions extension is the one that does.
- `kind: "service"` lends an object to the other extensions, under the key of its folder (`acme--payment`). An extension reads one with `context.use("acme--payment")`, and only if it declared that extension in `requires` or `integrates`.
- `context.use` gives `undefined` only for an extension that is not installed. For one that is installed and not declared, or whose service failed, it throws, and the application does not start while a declared service cannot be built: a right is never opened by a failure.
- `context.caller` is the person who called the route that started the run (`id` and `role`), read only. It is empty for an event, a schedule or a run that resumed.

## Functions of another extension

Share the functions of your extension in one file at its root, `public.ts`; the rest of it cannot be reached:

```ts
export { sendMail } from "./src/send";
```

Import what another shares by its owner and its name, never as the package `@owner/name`:

```ts
import { sendMail } from "#extensions/neithly-com/mail";
```

`npx neithly-studio extension add neithly-com/mail` brings its types and its comments, so that your editor completes it. They stay out of git: after a clone, `npx neithly-studio extension add` alone brings them all back, in the versions `extension.json` starts from. With a name, it brings the last version that is not a preview, and says which one it replaces: `build` then asks for that version at least. `--from <folder>` reads one you have not published yet.

`build` writes in `extension.json` that you need it, and from which version: adding your extension adds the other. One you can do without is read with `optional`, which gives `undefined` where it is not installed:

```ts
import { optional } from "@neithly-com/sdk";

const mail = optional("#extensions/neithly-com/mail");
await mail?.sendMail({ to, subject, text });
```

- `check` names an extension that is not on the marketplace, and a function that is gone or changed in the last version yours accepts. Without the network, it says what it did not compare. Set `MARKETPLACE_URL` to read another index than that of the official marketplace.
- The tool refuses to update an extension to a version without a function that another one uses.
- Two extensions cannot import each other, even with `optional`: put what they share in a third.
- An extension read with `optional` is imported nowhere else, not even with `import type`: your code would no longer compile without it.
- To share again what comes from another extension, name it: `export { sendMail } from "#extensions/neithly-com/mail"`, never `export *`.
- A shared function gets neither the settings nor the database of its extension: whoever calls it passes them. When it needs its own settings, lend a service instead.
- `extension.json` keeps the relations you write by hand; an import only adds its own. Remove the line of an extension you no longer import.

## Checks of an extension

A `*.check.ts` file exports `defineCheck({ name, run })`. `run` receives the project, which it can only read (`read(path)` and `list(prefix)` from the root), and returns the problems it finds: `{ file, path?, message }`. The tool never runs it. The checks of a branch do, with the code of the project and a time limit, and the problems appear in the list of the problems of the project with the others.

## Hook points

| `at`                   | What it does                                                                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.request@1`        | A function before each request: it may answer in place of the route                                                                                                                                                               |
| `nestjs.imports@1`     | Imports a NestJS module into the application                                                                                                                                                                                      |
| `api.roles@1`          | The role of a person: the `roles` provider that the guards ask                                                                                                                                                                    |
| `api.services@1`       | A service lent to the other extensions: the `service` provider                                                                                                                                                                    |
| `api.person-created@1` | Called when the application makes a person, again after a deletion included: clear what the extension kept under that id, so that a person made again takes nothing back. If it throws, the person is not made and the call fails |
| `api.simulation@1`     | Answers the simulation of Dev: given a role and maybe a person, tells what they could do, with the extension's own rules; it reads, never writes                                                                                  |
| `api.person-status@1`  | What the extension knows of a person, for their row in the console; it reads, never writes                                                                                                                                        |
| `api.person-action@1`  | An action on a person: `action(…)` makes it                                                                                                                                                                                       |

## Testing

| Function, in `@neithly-com/sdk/testing`    | Calls                               |
| ------------------------------------------ | ----------------------------------- |
| `callRoute(route, request, context)`       | A route, with its checks, no server |
| `authenticate(provider, headers, context)` | A provider: who is calling          |
| `callHook(hook, request, context)`         | A hook at `api.request@1`           |
| `callAction(action, id, context)`          | An action, on the person `id`       |
| `testExtension(extension, options)`        | The routes of a whole extension     |

`callRoute` and the others take `answers` in their context, such as `[email.answer({ send })]`: nobody answers in a test without it.

The README of the package, `packages/extension-sdk/README.md`, has the examples.
