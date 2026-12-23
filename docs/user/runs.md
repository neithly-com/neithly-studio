# Runs and monitoring

Find what happened in an environment, and act on it.

## Find a run

**Runs** lists the runs of an environment, live. Filter by workflow, status, version, period,
duration, error, input or step, and save a set of filters as a **view**. `j` and `k` go from one run
to the next, with its details beside the list. The **⋯** of a run, or a right-click on it, opens its
menu: open it, copy its id or link, show only its workflow, or act on it.

| Status                        | Meaning                                            |
| ----------------------------- | -------------------------------------------------- |
| **Queued**                    | Waiting for a free process                         |
| **Running**                   | A step is running                                  |
| **Asleep**                    | Paused until a date                                |
| **Waiting for an event**      | Waiting for that event, or for its time to run out |
| **Paused**                    | Paused by someone                                  |
| **Blocked · version missing** | No application running has the code of its version |
| **Completed**                 | Ended, with its result                             |
| **Failed**                    | Ended on an error                                  |
| **Cancelled**                 | Stopped by someone                                 |

A sleep or a wait that the test mode ended early says so in its step: **Planned duration** and **End: Cut short by the test mode** (an app whose code of the tool is up to date).

## Route calls

A route answers at once, so it creates no run. **Runs › Route calls** counts the calls of the last 24
hours by workflow: succeeded, refused, failed, and the last problem. Only the routes that run a
workflow are counted: a route written by hand in a controller is not, so the count stays at 0 for an
app that has none.

| Result        | Meaning                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------- |
| **Succeeded** | The caller got its answer                                                                   |
| **Refused**   | The workflow said no, with a 4xx: a slot already taken, a wrong password. Nothing is broken |
| **Failed**    | Something broke, with a 5xx: a variable missing, a database that does not answer            |

A refusal is never counted as a failure: it has its own amber count on the dashboard, in the charts and in **Monitoring**, outside the failure rate. The failures shown are the runs and the calls together ("0 runs · 2 calls").

| What to know                                                             | Rule                                                                                                                                    |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| The **Runs** tab of a workflow                                           | Its last 20 calls refused or failed, with their cause; a refusal never pushes a failure out. **See the logs** opens the request's lines |
| What the call sent                                                       | Not kept: it may hold personal data                                                                                                     |
| Request stopped before the workflow (missing key, invalid body, no turn) | Counted, for the workflow of its route                                                                                                  |
| Routes of the modules (a sign-in)                                        | Not workflows: read them in **Monitoring** and the logs                                                                                 |

These counts need the [code of the tool up to date](branches.md#updating-the-code-of-the-tool) in the project. Before that, refusals are counted with the failures, in the charts only.

## Read a run

Its page gives a timeline of the steps, what each one worked on, its result, its attempts and its
error. The names that look like secrets (`password`, `token`, `apiKey`…) are masked in the inputs of
the steps. Other values are shown as they are: do not log what nobody should read.

The detail of a step has tabs **Input**, **Output** and, for a step that failed, **Error**, as the
answer of an API has them. The name of the workflow, at the top of the page, opens its page.

**Flowchart** and **Stack**, beside **Timeline**, lay the run on the code of its own version, as
the branch of the environment has it (or the last commit that had it, for an old version): each
step says whether it is done, in progress, failed or not reached yet. A **Transaction** block says
it too, and **Rolled back** when it failed: none of the writes of its steps was kept. A click on a step the run
went through opens its detail, as in the timeline. Without a repository in the tool, only the
timeline reads the run.

When the application stops in the middle of a step, the step runs again at its next start. The page
says how many times, because an email or a payment may then have been sent twice. A step that stops or
freezes the application three times in a row fails, so that the application can answer again: correct
its code, then **Retry**. A deployment that stops the application does not count.

## Act on it

| Action       | Effect                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------ |
| **Cancel**   | Stops after the step in progress. Nothing is undone                                        |
| **Pause**    | Holds before the next step, until **Resume**                                               |
| **Retry**    | Takes up a failed run from the step that failed; the completed steps are not run again     |
| **Relaunch** | Starts a new run, with the same input: every step runs again, payments and emails included |

The page of a run keeps its attempts before each retry, and names the run it was relaunched from and
those relaunched from it.

On the page of a workflow, **Disable** stops new runs from starting. The runs in progress go on.

## Monitoring

**Monitoring** shows the runs over time, their durations, the slowest steps and the most frequent
errors. For each API, it adds the requests, the response times, the memory and the last logs; the page of an API has the same two blocks in its **Monitoring** tab. These
measurements are kept in memory by the application and start again with it. For a longer history,
[send them to an OpenTelemetry collector](code-reference.md#logs-and-traces).

The console also calls each API, to read it. Its own calls are hidden from the routes and the logs;
**Show the console's calls** brings them back.

## The database

**Database** opens on a card per table, with a search. A card shows a row as an object: each column, its type, `?` when it may be null, its key and the table it points to. Its **Schema** tab draws the tables on a canvas and lights the relations under the pointer.

| In the rows of a table | What it does                                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Extension tag          | Marks a table an extension brought                                                                                   |
| Private column         | Starts hidden (`privateColumn(…)`, see [private columns](your-code.md#a-private-column)); the Columns panel shows it |
| Related value          | Opens that row in a drawer, read only; its own related values open the next one                                      |
| **Filter**             | Filters joined by "and" or "or", in groups that nest, like the condition of an If                                    |
| Views                  | A sort and filters kept under a name, in this browser                                                                |
| Add, change, delete    | One row at a time, as a form or as JSON. **There is no undo**                                                        |
| Import                 | A file (CSV, TXT, JSON, or the `INSERT` of a SQL file) or pasted cells                                               |

About imports:

- The first line may name the columns as a spreadsheet writes them (`Catégorie` for `categorie`); a value of a list may differ in case or accents.
- A quote never closed, a row with another separator, a missing required value or a value outside a list are refused in the preview, with the row.
- A text in a number column is marked in the preview, and nothing is imported until corrected.
- A zero in front of a number does not stay: `0612…` is added as `612…`.

> A protected environment is read-only here, except for [the access of a person](access.md#give-a-role-or-block-someone). Elsewhere, an API running in production only accepts writes with `ADMIN_DATA_WRITES=on`.
