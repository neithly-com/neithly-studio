# Workflows

A workflow is a sequence of steps that survives failures and waits.

A workflow is started by an **HTTP request**, by an **event**, or on a **schedule**.

|                   | HTTP request                 | Event                            | Schedule                         |
| ----------------- | ---------------------------- | -------------------------------- | -------------------------------- |
| Who waits         | The caller, for the response | Nobody                           | Nobody                           |
| Recorded as a run | No                           | Yes, step by step                | Yes, step by step                |
| After a crash     | The request fails            | The run resumes where it stopped | The run resumes where it stopped |
| Sleep, wait       | Not available                | Available                        | Available                        |

A scheduled workflow is created with **Schedule** as its trigger: choose how often it starts (every
few minutes, each hour, day, week or month, or a cron expression of five fields) and the time zone.
The window shows its next starts. It receives no input and has no route. Times missed while the
application was stopped give one run, not one each.

For long work started by a request, let the request emit an event, and respond at once.

A workflow that runs in the request leaves no run, so the Workflows page counts its calls instead:
its bars show them by the hour, with the failures, from an API of revision 22. The page of such a
workflow draws them too, larger, with its calls and its failures of the last 24 hours. Its **Runs**
tab lists its last calls refused or failed, with their cause ([Route calls](runs.md#route-calls)).

The page of a workflow shows its steps as the branch of the environment has them, read only: as a
flowchart, as a stack, or as its **Code**, coloured and numbered. **Open in the editor** changes it.

## Parts

| Part                                                    | What it does                                                                                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Code step**                                           | Runs your code, and records its result                                                                                                                                                          |
| **HTTP call**                                           | Calls another service                                                                                                                                                                           |
| Database steps                                          | Read, insert (or update the row already there: pick the column that finds it and the columns to update), update or delete rows                                                                  |
| **Function**                                            | Uses a function shared by several workflows                                                                                                                                                     |
| **Extension** nodes                                     | Run a node of a module added to the project, grouped by category                                                                                                                                |
| **If**, **Switch**, **For each**, **While**, **Repeat** | Choose and loop; **Switch** goes to the case that matches a value (its drawer adds, renames and removes the cases), **While** repeats as long as a condition holds (it starts false: change it) |
| **Sleep**                                               | Pauses the run, for minutes or for months, without using a process                                                                                                                              |
| **Wait**                                                | Waits for an event, for a limited time; its drawer chooses the event among those of the application                                                                                             |
| **Emit**                                                | Emits an event, which its drawer can change for another one                                                                                                                                     |
| **Launch a workflow**                                   | Starts another workflow of the application, without waiting for it                                                                                                                              |
| **Try**, **Fail**, **Return**                           | Handle a failure, refuse, or end with a value (added from the « + » menu, group End; a Return's drawer is a form: one field per entry of what it gives back)                                    |
| **Transaction**                                         | A block of steps that write to the database: all their writes are kept, or none                                                                                                                 |
| **Wait for its turn**                                   | In a Transaction: one request at a time for the same value, the others go on; it is let go when the block ends                                                                                  |
| **Group**, **Undo**                                     | Undo the completed steps of a group, or of the whole run                                                                                                                                        |

A code step that does several things lists them under its card, in the order of its code: its queries,
its calls and its emissions, and its refusals, each as a red row (« If `input.endDate < input.startDate`
· Fail 400 »; the message shows when the pointer rests on the row). A refusal thrown with `WorkflowError`
or with an exception of Nest (`BadRequestException`, `NotFoundException`, `ConflictException`…) is
read the same, and so is one written directly in the workflow's `run`. What the console does not
recognise stays a « Code » row.

Deleting a step asks nothing: a message with **Undo** stays for 8 seconds and puts it back.

The editor marks a part before anything runs, and says why when the pointer rests on the mark: a read
of one row with no condition, a loop whose condition is always true or that nothing in the loop
changes, and an HTTP call with no address. A run that still goes round is cut at 10,000 steps.

### Calling a service

The drawer of an **HTTP call** has two modes. **Project application** chooses the **Application** it
reaches, then a **Route** among those the workflows of that application answer: the route gives the
method, and a route with a parameter (`/invoices/:id`) asks its value. An application whose routes
are not read, or **Write another path…**, asks the method and the **Path**. The address is read from the
variable `APP_URL_<SLUG>`, which the tool gives to Dev and which you set where you host Staging and
Production. A route deleted or changed since the call was written shows as written, without a warning:
the call fails with a 404 when it runs. **External address** takes any address and a method, and
checks nothing. A route
of the other application that only applications may call also needs their secret, added in the code
(`appsHeaders()`). **New attempt** says how many times the call is tried: only when the server is down
or does not answer, never on a 404 or a 422.

### Launching another workflow

**Launch a workflow** starts any other workflow of the application, however that one starts (an
event, a route, by hand). Its drawer has a select of the workflows, and gives the input that workflow
asks for, field by field. The launched run is a run of its own: this one does not wait for it, and
its failure does not fail this one. A workflow that would lead back to this one is not offered.

A node of a database read is named after its table (`order`, `orderList`), and what it reads is
offered with the columns of that table. **For each** asks for the list it goes over. A condition on a
row that may be missing is marked: its drawer adds the failure for that case. The end of a route's
workflow says when nothing is sent back to the caller, and returns the last result in a click.

### Writing all or nothing

**Transaction** is a block, as **Try** is: add it, then add steps in it. If one of them fails, nothing
the block wrote or emitted is kept, and the failure goes up to the workflow, or to the **Try** around
the block. To validate an invoice and close its site together, put both steps in one.

- The database waits while the block runs. So it holds no **Sleep**, no **Wait**, no **Launch a
  workflow** and no other transaction: the menu does not offer them there, and the editor reports one
  written in the code. To start something once the writes are kept, **Emit** an event in the block.
- An HTTP call in it gets a warning, also one made by a step of a function or by a node of an extension:
  undoing the block does not undo the call. Make it before or after.
- It holds no **Undo** either: a step that fails already undoes the whole block.
- A step in it is tried once, whatever its number of attempts.
- In the code, do not change in it a variable declared outside: a run that resumes after the block
  failed would not have the value. The editor warns about it; return the value from the block instead.

A step written with `transactional: true` works as before.

## Rules that matter

1. **Put every effect in a step.** After a crash, the code outside the steps runs again. Reading the
   clock, drawing a random number and calling a service belong in a step. The editor warns of them in
   `run`, also when a function of the file, or of a file it imports, does it.
2. **A step may run twice.** If the process stops after the effect and before the record, the step
   starts again. Give the service the idempotency key of the step (`stepInfo().idempotencyKey`), or
   make the step transactional when it only writes to your database.
3. **Choose what to do on failure.** A step has a number of attempts and a delay that doubles each
   time. After the last one, the failure goes up to the workflow, unless the step says to continue.
4. **Two requests at once.** A double click, a client that retries, or two people can start the
   same workflow together. A client that sends the same `Idempotency-Key` header with a request gets
   the answer of the first one and starts nothing again. If the server stops in the middle of the
   first one, the next request with its key runs the workflow again: what a **Transaction** block
   wrote is never written twice (the request is refused with 409 if the block had already kept its
   writes; the same when it fails after the block kept them), but **outside of a Transaction, what was already done can be done twice**. For two people who change the same row, make
   the write conditional (update the row only if it is still as the workflow read it). To add a row that depends on a
   total, or that must not overlap another, such as a booking of an item for dates, put the steps in a
   **Transaction** and start it with **Wait for its turn** on what the requests have in common (the
   item). Requests for the same item go one after the other and the others do not wait; after 10
   seconds a request is answered 409, which means « try again ». The Problems panel offers it in one
   click (« Make the second one wait »). A row that must exist only once, such as one account per email,
   takes a unique column. The Problems panel warns you when it recognises the case, and stops once
   the step locks the row it depends on (`select … for update`), checks it again and then writes, all
   in one transaction.

## Change a route

In the **Settings** tab of an HTTP workflow, **Route** gives its **Method** and its **Path**. Changing them writes the workflow and the controller of its module, as drafts, together: changed on one side only, the route would answer 404. Where no controller of the project serves it, the route is read only and the Code view says what is there. **Access** is [its own setting](access.md).

## Fields returned

An insert, an update and a delete offer **Fields returned**: the columns of the row that the step gives back to the next ones. With none picked, the step returns nothing.

## What a route refuses

A route answers 400 to an input that is not valid, and to a body with a field it does not take: a
mistyped field is never dropped without a word. A route that receives more than it reads, such as the
webhook of another service, writes its body with `z.looseObject` in the code. When the database is
away, or still busy with other requests after several tries, a route answers 503.

A step with several attempts is tried again when it fails. An HTTP call is tried again only when the
service is down or does not answer in time (a 5xx, a network failure, 408, 409, 425 or 429): any other
refusal, such as 404 or 422, would get the same answer.

## What stops a loop without end

A run stops, as failed, after **10 000 steps**: a loop whose condition stays true ends there. A chain
of **20** events and launches is the longest: a workflow that emits the event that starts it, or
launches itself, is stopped there, and its run says it. What was already written stays, but for the **Transaction** block the limit
is reached in. A workflow that needs more says `maxSteps` or `maxEventChain` in its code, in
`@Workflow`.

## Undo

A step can have another that undoes it: refund for charge, cancel for book. When a later step fails,
**Undo** calls them from the last to the first.

## Versions

A durable run keeps the code it started with. Adding a step at the end does not disturb the runs in
progress. Removing or moving a step does: the workflow then gets a new version.

The tool does it at the commit: the old code is kept beside the workflow, in
`<workflow>.v<N>.workflow.ts`, for the runs that still need it. Once no environment has any left,
the Problems panel offers to remove it. **Help › Versions** in the console says more.

You do not need to write the number yourself. If you do, the commit window says how many runs still
use the old version, and **Keep the old code** writes it beside the workflow, in the same commit.
Without it, these runs are blocked until you restore that code.
