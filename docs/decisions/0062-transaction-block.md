# 0062. A Transaction block that holds steps

Date: 22 December 2026. Status: accepted; the engine is built, the reader and the editor are not yet
(#1047). Adds a primitive to those of ADR 0023, and changes how the editor shows a step written
`transactional: true` (the engine runs it as before).

## Context

A transaction is a setting of a step: `@Step({ transactional: true })`. To write an invoice and its
site together, both writes must be actions of one step. The editor then shows a single step, each
write is a line in it rather than a node, and a step that exists already cannot join in without
its code being moved.

The owner asked (feedback of 21 December 2026, R31) for a Transaction block that holds the steps, as
the Try block does, in place of the option on each step.

The setting does two things that were never told apart:

1. it groups the writes of a step: all of them, or none;
2. it records the step in the same transaction as its write, so that a crash between the two does
   not write twice. A step with one write needs this too, which is why the editor adds the setting
   by itself.

The block replaces the first. The second is a guarantee of the engine, not a choice of the author.

## Decision

### In the code

`transaction(name, work)` is imported from `@repo/workflow` and written like `group`:

```ts
const invoice = await transaction("validate", async () => {
  const validated = await this.validateInvoice(input.invoice_id);
  await this.closeSite(input.site_id);
  await emit(invoiceValidatedEvent, { invoice_id: input.invoice_id });
  return validated;
});
```

- **The name prefixes the keys** of what it holds (`validate.closeSite`), as a group does, and is
  numbered when it comes back.
- **It has no settings.** What handles its failure is a Try around it.

### What the engine guarantees

- **All or nothing.** The writes of its steps, its emissions and their rows in the journal commit
  together. When the block fails, none is kept.
- **Its steps stay steps.** Each has its row, so a replay gives back their recorded values and runs
  the body again without writing, as for a group. A run cut in the block starts it again from its
  beginning, with nothing left of the first time.
- **A failure is recorded** on the block, and on the step that failed, once the rollback is done. A
  replay throws it again without running the body.
- **Each step runs in a savepoint.** A failure caught inside the block undoes that step alone, and
  the block goes on. Without it, Postgres refuses every statement after the first that fails.
- **A step already `transactional: true` joins the block**: it can be put in one as it is.
- **`onFailure: skip` works in the block**, through the savepoint. **`attempts` does not count
  there**: a new attempt is a pause of the run, and a transaction cannot stay open meanwhile.
- **It ends only once nothing runs in it.** A step it did not await would write after the commit, or
  survive the rollback: the block waits for it, then fails the run and keeps nothing.
- **A retry of the run** does a block that failed again as a whole. A step whose failure was caught in
  a block that committed is not done again: it would write outside its transaction.
- **The undo of its steps** is known only once the block has committed.
- **In a request** (`runSync`), the same holds, without the journal.
- **An emission written directly in the block** goes in its transaction, as one made in a step.
  `this.db` outside a step stays an error, in a block as anywhere in `run`.
- **The block is one step for who drives the run.** A pause or a cancellation asked while it runs
  takes effect after it. In test mode, a stop set on one of its steps stops before the block, and
  going step by step passes it in one go: stopped inside, it would start again from its beginning
  each time.
- **The lease** is checked just before the commit, as for a transactional step: a worker that lost
  its run commits nothing.

Two traps for whoever builds it:

- **Nothing in the block writes the row of the run before the end.** Forgetting the cuts after a
  checkpoint does (`wentOn`): done by a step of the block, it would lock the row, the heartbeat would
  wait for it, and the lease would expire. The block does it once, just before its commit. Its own
  `running` row is written before, in another transaction, so that a cut in it is counted.
- **A halt of the engine in the block is thrown, not awaited forever** as it is elsewhere in `run`:
  the transaction must roll back.

### What a block refuses

| In the block           | What happens                   | Why                                                     |
| ---------------------- | ------------------------------ | ------------------------------------------------------- |
| `sleep`, `waitFor`     | error in the editor and at run | the transaction would stay open during the pause        |
| `launch`               | error in the editor and at run | the run it starts would outlive a rollback: emit        |
| `rollback`             | error in the editor and at run | a failure already undoes the block                      |
| another `transaction`  | error in the editor and at run | it would not commit on its own, which its name suggests |
| an HTTP call           | warning in the editor          | the transaction waits for it, and it cannot be undone   |
| a step with `attempts` | warning in the editor          | it is tried once there                                  |

`if`, `for`, `switch`, `try`, `group`, `emit` and the steps of functions are all allowed.

### In the editor

- **Transaction is a block** of the add menu, drawn as a frame like Try and Group.
- **The word is kept for the block.** A step written `transactional: true` shows as what it does;
  its drawer still says that its writes leave together.
- **The editor still writes `transactional: true`** on a new step that writes one row, for the
  second reason above. It is not offered as an option.

The screens follow the mockup the owner approved on 22 December 2026.

## Compatibility

- **`@Step({ transactional: true })` stays**, with no end planned. No project has to change its
  code, and no run under way is touched.
- **No migration.** The block is a row of `wf.steps` of the existing kind `step`.
- **A project whose engine is older** has no `transaction` to import: its type check says so, and the
  update of the tool code brings it, as for `launch` (ADR 0059).
- **Putting steps of a durable workflow in a block changes their keys**, so the commit makes a new
  version of the workflow (ADR 0022), as putting them in a group does.
- **The generator is unchanged**: the `transaction` of a definition is still written as one
  transactional method, which remains right.

## Set aside

- **The block as one large step**, its steps run as ordinary code in it. Little to build, but the
  journal would show one row for the whole block, and a variable given a value in it would be empty
  on replay.
- **Turning existing transactional steps into blocks.** It would rewrite the code of projects and
  change the keys of their runs, for the same result.
- **Attempts on the block.** Nothing asks for it yet; it can be added without changing what is
  written.
- **Removing `transactional`.** A step with one write would be written twice after a crash.

## Consequences

- While a block runs, the journal shows the block alone: the rows of its steps appear when it
  commits.
- A block holds a connection to the database until its end, and locks the rows it changed: it is for
  writes, not for long work.
- A variable declared outside the block and given a value in it is not safe to read after a failure:
  the first execution has the value, a replay does not run the body and has none, so a `catch` could
  go another way. The editor warns of such an assignment: the block returns the value instead, which
  only a block that succeeded gives.
