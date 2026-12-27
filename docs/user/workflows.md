# Workflows

A workflow is a sequence of steps that survives failures and waits.

A workflow is started by an **HTTP request**, by an **event**, or on a **schedule**.

|                   | HTTP request                 | Event                            | Schedule                         |
| ----------------- | ---------------------------- | -------------------------------- | -------------------------------- |
| Who waits         | The caller, for the response | Nobody                           | Nobody                           |
| Recorded as a run | No                           | Yes, step by step                | Yes, step by step                |
| After a crash     | The request fails            | The run resumes where it stopped | The run resumes where it stopped |
| Sleep, wait       | Not available                | Available                        | Available                        |

![The window of a new workflow](images/en/start-on-a-schedule-new-workflow.webp)

A scheduled workflow is created with **Schedule** as its trigger: choose how often it starts (every
few minutes, each hour, day, week or month, or a cron expression of five fields) and the time zone.
The window shows its next starts. It receives no input and has no route. Times missed while the
application was stopped give one run, not one each.

For long work started by a request, let the request emit an event, and respond at once.

A workflow that runs in the request leaves no run: the Workflows page counts its calls by the hour, with the failures, and its page lists the last calls refused or failed ([Route calls](runs.md#route-calls)).

## Parts

| Part                                                    | What it does                                                                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Code step**                                           | Runs your code, and records its result                                                                                                         |
| **HTTP call**                                           | Calls another service                                                                                                                          |
| Database steps                                          | Read, insert (or update the row already there: pick the column that finds it and the columns to update), update or delete rows                 |
| **Function**                                            | Uses a function shared by several workflows                                                                                                    |
| **Extension** nodes                                     | Run a node of a module added to the project, grouped by category                                                                               |
| **If**, **Switch**, **For each**, **While**, **Repeat** | Choose and loop; **Switch** goes to the case that matches a value, **While** repeats as long as a condition holds (it starts false: change it) |
| **Sleep**                                               | Pauses the run, for minutes or for months, without using a process                                                                             |
| **Wait**                                                | Waits for an event, for a limited time                                                                                                         |
| **Emit**                                                | Emits an event                                                                                                                                 |
| **Launch a workflow**                                   | Starts another workflow of the application, without waiting for it                                                                             |
| **Try**, **Fail**, **Return**                           | Handle a failure, refuse, or end with a value                                                                                                  |
| **Transaction**                                         | A block of steps that write to the database: all their writes are kept, or none                                                                |
| **Wait for its turn**                                   | In a Transaction: one request at a time for the same value, the others go on; it is let go when the block ends                                 |
| **Group**, **Undo**                                     | Undo the completed steps of a group, or of the whole run                                                                                       |

![The list of parts to add to a workflow](images/en/workflows-add-node.webp)

A code step that does several things lists them under its card, in the order of its code: its queries,
its calls and its emissions, and its refusals, each as a red row (« If `input.endDate < input.startDate`
· Fail 400 »; the message shows when the pointer rests on the row). A refusal thrown with `WorkflowError`
or with an exception of Nest (`BadRequestException`, `NotFoundException`, `ConflictException`…) is
read the same, and so is one written directly in the workflow's `run`. What the console does not
recognise stays a « Code » row.

The editor marks a part before anything runs, and says why when the pointer rests on the mark: a read
of one row with no condition, a loop whose condition is always true or that nothing in the loop
changes, and an HTTP call with no address. A run that still goes round is cut at 10,000 steps.

### Calling a service

The drawer of an **HTTP call** has two modes.

| Mode                    | You give                                                                                                                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project application** | The **Application**, then a **Route** among those its workflows answer: it gives the method, and asks the value of a parameter (`/invoices/:id`). Without the list, or with **Write another path…**, you give the method and the **Path** |
| **External address**    | Any address and a method. Nothing is checked                                                                                                                                                                                              |

| What to know                   | Rule                                                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Address of an application      | The variable `APP_URL_<SLUG>`: the tool gives it to Dev, you set it where you host Staging and Production |
| Route deleted or changed since | The call shows as written, without a warning, and fails with a 404 when it runs                           |
| Route for applications only    | Add their secret in the code (`appsHeaders()`)                                                            |
| **New attempt**                | Only when the server is down or does not answer, never on a 404 or a 422                                  |

### Launching another workflow

**Launch a workflow** starts any other workflow of the application, however that one starts (an
event, a route, by hand). The launched run is a run of its own: this one does not wait for it, and
its failure does not fail this one. A workflow that would lead back to this one is not offered.

### Writing all or nothing

**Transaction** is a block, as **Try** is. If one of its steps fails, nothing the block wrote or emitted is kept, and the failure goes up to the workflow, or to the **Try** around it. To validate an invoice and close its site together, put both steps in one.

| In a Transaction                                                | Rule                                                                                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Sleep**, **Wait**, **Launch a workflow**, another Transaction | Not allowed: the database waits while the block runs. To start something once the writes are kept, **Emit** an event |
| HTTP call                                                       | Warned: undoing the block does not undo the call. Make it before or after                                            |
| **Undo**                                                        | Not allowed: a failing step already undoes the block                                                                 |
| Attempts                                                        | A step is tried once, whatever its number of attempts                                                                |
| Variables declared outside (in code)                            | Do not change them: a resumed run would not have the value. Return it from the block                                 |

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
4. **Two requests at once.** A double click, a retry or two people can start the same workflow together.
5. **One step at a time.** The engine runs the steps one after the other, each with `await`. `Promise.all([a(), b()])` and a call without `await` are refused by the editor: write `await a(); await b();` instead. The editor also shows as one **Code** block what it cannot read as blocks, such as steps called from a private method of the class or inside a ternary (`x ? await a() : await b()`): they run, but the diagram and the effects preview leave them out, and the Problems panel warns of them (the method and the line of its step). Use an **If** block, or call the steps from `run` itself, to see them.

| Case                                               | What to do                                                                                                                                                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The same request sent twice                        | The client sends the same `Idempotency-Key` header: it gets the first answer, and nothing starts again                                                                                                     |
| The server stops during the first one              | The next request with its key runs the workflow again. What a **Transaction** wrote is never written twice (409 if the block had already kept its writes); what was done **outside** one can be done twice |
| Two people change the same row                     | Update the row only if it is still as the workflow read it                                                                                                                                                 |
| A row that depends on a total, or must not overlap | A **Transaction** that starts with **Wait for its turn** on what the requests share (the item). Others do not wait; after 10 seconds, 409 means « try again »                                              |
| A row that must exist once (an account per email)  | A unique column                                                                                                                                                                                            |

The Problems panel warns you when it recognises such a case, and offers the fix (« Make the second one wait »). It says each problem in the same order: what happens, why, what to do, with the detail last. Two more have a button under their text: a step whose write a restart would do twice (« Put the step in a Transaction ») and a route that another takes the requests of (« Put the route before »). When a column an old version still uses is gone, the panel says how many runs are under way on it, or that none is, once every environment where the version runs has answered; until then it gives no number. It stops once the step locks the row (`select … for update`), checks again and writes, all in one transaction. When the request holds two values that each name a row of the table written (a student and a course, for the enrolments of a course), the panel keeps the warning but offers no button: which one the requests share is yours to say, so add **Wait for its turn** in a **Transaction** block yourself, on the one you count (the course).

## Change a route

In the **Settings** tab of an HTTP workflow, changing the **Method** or the **Path** of the route writes the workflow and the controller of its module, as drafts, together: changed on one side only, the route would answer 404. Where no controller of the project serves it, the route is read only and the Code view says what is there. **Access** is [its own setting](access.md).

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

A route that goes past the limit answers `500` with a sentence that says why: the limit and the way to raise it
in development, a plain sentence in production, where the details of the code stay in the logs.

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
