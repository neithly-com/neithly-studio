# 0110. Services an extension brings

Date: 27 December 2026. Status: accepted (#1997). The owner approved the principle on 26 December 2026 and
left the choices below to whoever builds it. Completes 0104 and 0109.

## Context

Four services come with the tool (ADR 0104): `email`, `files`, `notify` and `ai`. An extension that needs a
fifth one, to take a payment for instance, has to name the extension that gives it, and the project cannot
choose another. Adding each of them to the tool would make it know the trade of its users.

## Decision

- **A `*.service.ts` brings a service**, made by the `service(…)` that makes those of the tool, and
  `public.ts` shares it. An extension that asks for it, or answers it, imports it as any shared function:

  ```ts
  // acme/payment, src/payment.service.ts
  export default service("Payments", {
    charge: { input: { amount: z.number() }, output: { id: z.string() } },
  });

  // acme/payment, public.ts
  export { default as payment } from "./src/payment.service";

  // ada/shop
  import { payment } from "#extensions/acme/payment";
  ```

- **From there it is a service like the others**: the project agrees to it for each extension, chooses once who
  answers, and finds it in the same screens, in the words of its author with the extension beside it.
- **Its name in a project is `acme--payment.payment`**: the key of its extension, then its file. Two extensions
  may each bring a `payment`. The tool writes that name in the file as it installs it, as it writes the key of
  whoever asks (ADR 0104); an author who writes it is refused.
- **Its text is read, never run**: a text and functions written in the file, with nothing imported from another
  one. Anything else is refused by `build`.
- **What an extension asks of another is known at the install**, not by `build`: the other one is not there to
  read. The lock file says what each extension brings (`brings`, version 13).
- **It only ever gains optional fields**, as an event (ADR 0097). An update that changes the rest is refused, as is
  one that turns a shared function into a service while an extension installed takes it as a function, and one that drops a service another still asks for or answers.
- **The code of the project answers in `src/acme--payment.payment.answer.ts`**, in the applications that have the
  extension. Removing the extension takes the file away as the tool wrote it; filled in, it
  stops the removal, which names it.
- **A service is taken by `import { … }` only**, in each file that uses it. With `optional`, `import *` or handed on
  to another file, the tool could not write who asks: the install is refused.

```mermaid
flowchart LR
  classDef auto fill:#ddf4ff,stroke:#0969da,color:#1f2328
  classDef you fill:#fff1c2,stroke:#9a6700,color:#1f2328
  classDef stop fill:#fde2e1,stroke:#c0392b,color:#1f2328
  classDef same fill:#f3f4f6,stroke:#8c959f,color:#1f2328
  p["An extension brings<br/>the service: Payments<br/>(what is asked,<br/>what comes back)"]:::same --> t["The tool keeps it<br/>beside its own services"]:::auto
  a["Another extension<br/>asks for a payment"]:::same --> t
  t --> c{"Who answers<br/>in this project?<br/>(your choice, once)"}:::you
  c -->|an extension| d["Stripe, PayPal…"]:::auto
  c -->|the project| e["A function written<br/>by the developer"]:::auto
  c -->|nobody| f["The call fails and says<br/>where to choose"]:::stop
```

## Rejected

- **`import { payment } from "#services/acme/payment"`**: a second way to name an extension, for the same file.
- **The author writes the name**: two extensions could take the same one, or that of a service of the tool.
- **`optional` for a service**: `payment.available` already says that nobody answers. An extension that does
  without the other one altogether cannot ask for its service.
- **Refusing to remove an extension whose service the project answers**: only a file somebody filled in is worth
  stopping for.

## Limits

- An extension that asks for a service requires the one that brings it: that one is added with it, and cannot be
  removed before it.
- A service needs its file to say everything: a schema shared with a route is written twice.
