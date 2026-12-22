# 0068. The nodes of an extension are called as typed functions

Date: 22 December 2026. Status: accepted, built in part (#1073): the typed calls, the
runtime, their reading and writing by the editor and the conversion of the old calls, and the
form of a node are, the labels of its fields are not. Replaces, in ADR 0051, the point that a step of a node calls
`runExtensionNode`, and the one that the runtime of the extensions is copied into a project once.
ADR 0069 also writes that runtime again with the code of the signed-in users and with an update of
the tool.

## Context

A step that runs a node of an extension is written:

```ts
return runExtensionNode("neithly-com--basic-auth", "hash-password", { password: "" });
```

Two strings name the node and nothing is typed: a wrong name, a missing field or a field of the
wrong type is known only when the step runs, and what it gives is `unknown`. The editor shows the
step as code, so its inputs are typed in the code too.

The owner asked (feedback of 21 December 2026, R19) for a typed call such as
`BasicAuth.hashPassword()`, for the inputs of the node to be fields of the form, and for `define…()`
to stay, since the JSON is made from it.

## Decision

### In the code of a workflow

```ts
import { BasicAuth } from "#src/extensions";

@Step()
async hashPassword(input: Input) {
  return BasicAuth.hashPassword({ password: input.password });
}
```

- **One object per extension, one function per node.** The object is the name of the extension in
  PascalCase (`basic-auth`: `BasicAuth`), the function the name of the file of the node in camelCase
  (`hash-password.node.ts`: `hashPassword`).
- **The types come from `defineNode`**: the function takes the input of its `input` schema and gives
  the output of its `output` schema, `unknown` when it declares none. TypeScript checks the call,
  and the editor completes it.
- **It runs what `runExtensionNode` runs**: the same checks of the input and the output, the same
  services.
- **The step stays a step**: `@Step`, its key, its attempts and its journal do not change.

### Where the functions come from

The tool writes them in `src/extensions.ts` of the application, the file it already owns whole and
writes again at each change (ADR 0051):

```ts
export const BasicAuth = nodeCalls(EXTENSIONS, "neithly-com--basic-auth", {
  hashPassword: neithlyComBasicAuth3,
});
```

- **An author changes nothing.** `defineNode`, the manifest and the plan stay as they are: the plan
  still names the file of the node, and `build` still makes the JSON from the `define…()` calls.
- **A name JavaScript already has** (`Date`, `Map`) takes the suffix `Extension`, so that importing
  it hides nothing, and one that would start with a digit takes a `_` before it. Two names that
  would be the same in one application, or in one extension, are refused at the install.
- **The element index reads this file** to know how each application calls each node. The rule that
  makes the names is written in one place, and the editor offers the typed call only where the
  application has it.

### The fields of the form

- **The fields are those of the `input` schema of the node**, which the element index already reads:
  their names, their types, whether they are optional, their constraints.
- **An author may label them**, in an optional `fields` of `defineNode`, whose keys are checked
  against the input:

  ```ts
  fields: { password: { label: { en: "Password", fr: "Mot de passe" } } }
  ```

  Without it, a field shows its name.

- **A new step gives the required fields an empty value** where their type has one (a text, a
  number, a boolean, a list, an object), and leaves the optional ones out. A choice, a date or a
  type the reader does not know has none: the field is left out, so the call does not type check
  until it is given. A required field wears a tag that says so.
- **A value is read and written as that of an HTTP step**: a reference, a fixed value or an
  expression, what it reads of `run` passed to the method of the step. An input that is not an
  object written field by field is left to the code.

The screen follows the mockup the owner approved on 22 December 2026.

## Compatibility

- **The code already written keeps running.** `runExtensionNode` stays exported, with no end
  planned, and the editor reads both forms: an old step gets its form without being rewritten.
- **An application gets the typed functions the next time the tool writes its
  `src/extensions.ts`**: when one of its extensions is added, updated or removed, or has a route
  changed. Until then the editor writes `runExtensionNode` there, since the other form would not
  compile.
- **Migration**: installing or updating an extension also turns the calls
  `runExtensionNode("…", "…", { … })` of the workflows of its applications into the typed ones, in
  the same branch, whose diff shows them. Only a call whose two names are plain strings of an
  installed node is changed, and only when its input is an object written field by field, with
  every required field and no other than those of the node. The keys of the steps stay, so the runs
  under way go on and no new version of the workflow is needed (ADR 0022).
- **A migrated call may fail the type check although it ran**: a value typed `unknown`, or wider
  than the field, was accepted before and checked at run time. The tool does not run TypeScript to
  install, so it cannot tell; the check of the branch says it before the merge, and
  `runExtensionNode` can be put back for that call.
- **The runtime follows.** `packages/extension-sdk` was copied into a project once and never
  again, so a project made before would lack `nodeCalls`, and any extension using something newer
  of the SDK would not build. The tool now owns it whole, as it does the lists, and writes it again
  with them, a removal and a change of a route included. A change made in it by hand is replaced,
  which the diff of the branch shows.
- **Published extensions work as they are**: Basic Auth 1.1.0 gets typed functions and a form with
  no new version. A version that uses `fields` needs a tool that knows it, and says so in its
  `engines.nocode`.

## Set aside

- **Importing the node from its package** (`@repo/neithly-com--basic-auth/src/hash-password.node`).
  Typed too, but the workflow would know the files of the extension, and the node would run without
  the services and the settings of the application.
- **Functions written by the author of the extension** (`export const BasicAuth = { … }`). One more
  thing to write, to keep in line with the nodes, and to publish again for every extension.
- **Types on `runExtensionNode`**, its strings checked by a map of the nodes. No new form, but the
  call reads as badly, which is what was asked to change.
- **Injecting the extension in the class of the workflow** (`this.basicAuth.hashPassword()`), as a
  function of the project is. It needs a class per extension and a change of the module of each
  workflow, for the same types.
- **The fields in the plan.** The plan would repeat the schema, and the two could differ.

## Consequences

- `src/extensions.ts` grows by one object per extension that has nodes.
- Renaming the file of a node breaks the code that calls it, as before, but the type check says it.
- `runExtensionNode` can be removed only by a later decision, once no project calls it.
