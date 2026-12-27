# 0112. The index of a branch with its drafts

Date: 27 December 2026. Status: accepted (the diagram below approved by the owner on 26 December 2026), built. Completes 0020

## Context

The element index (0020) is made by the executor from the last commit of a branch. The console merged the drafts into the `elements` it lists, but the **problems that only the whole project can say** (a workflow no module lists, a route nothing serves, a workflow with no caller, an HTTP call in a transaction through a service) were hidden as soon as one draft existed, because they could be stale. While one worked, the project showed no warning at all; they came back after the commit (#2093). Computing the index also ran in the main process of the executor: 1.6 s for 1,000 files, 5.4 s for 2,000, during which nothing else was served.

## Decision

- **The index takes the drafts as input, on the same route.** `GET /projects/:id/repository/index?branch=…&drafts=true` (no new public route; the default is `false`, the answer as before). The API reads the drafts of the branch (utf-8 ones only) and gives their paths and texts to a new internal route of the executor, `POST index`. The answer keeps its shape, with `atCommit` and `tookMs` added.
- **The executor keeps the files of the newest commits** and overlays the drafts on them (`overlayDrafts`: a draft replaces, adds or deletes a file; a binary, a too large (over 512 KiB) or an unread kind of file changes nothing). Problems of the history (version of a workflow) stay those of the commit.
- **Rule 1, a worker for both computations.** The index of a commit and the index with drafts run in a process apart (`apart.ts`, `index-worker.ts`) where the executor is bundled; the main process only copies the files and the result (about 1 to 2 ms measured), and no other project waits for the computation. From sources, as in tests, it runs in process.
- **Rule 2, one answer per branch.** One computation at a time per project and branch, shared by the tabs; the newest request replaces the ones waiting; the result is kept by commit and by the hash of the drafts (8 kept).
- **Rule 3, the console waits and spaces its requests.** It asks after a typing pause of about 2 s, then at least 4 times the last duration the server reported, at most 30 s; nothing is asked with no draft. What it already shows stays until the answer.
- **Rule 4, a fallback that says so.** Over 10 s, or if the process fails, the answer is the index of the commit with `atCommit: true`; the console says "the warnings are those of the last commit" and shows no error.

## Diagram

```mermaid
flowchart LR
  subgraph before["Before"]
    c1["Console"] -->|"GET /index?branch"| e1["Executor<br/>index of the last commit<br/>(main process, 1.6 s at 1,000 files)"]
    c1 -.->|"a draft exists: project problems hidden"| c1
  end
  subgraph after["After"]
    c2["Console<br/>typing pause, then spaced"] -->|"GET /index?branch&drafts=true"| a2["API<br/>reads its drafts"]
    a2 -->|"POST index: paths + texts"| e2["Executor<br/>files of the commit (kept) + drafts"]
    e2 -->|"worker process"| w2["index of the branch with drafts"]
    w2 -.->|"over 10 s or failure"| f2["index of the commit, atCommit"]
  end
```

## Alternatives set aside

- Reading the 2,000 files from the console: too heavy.
- A route dedicated to drafts: the same cost and one more contract.
- Fixing each warning one by one in the console, as done for the service case (PR 2095, one open file): endless.

## Consequences

- The warnings of the project follow the drafts. On a big project the update comes seconds after typing stops; the cost is a computation per pause, in a process that blocks nothing.
- The contract of `GET /index` gains a query parameter and two optional fields; the executor gains one internal route.
- Memory: the files of the two newest commits of each project are kept (at most 2,000 files, the limit of the index, so a few tens of MiB for a big project) and let go for older commits; an index with drafts of a commit whose files were let go reads them again. The lock of the project is held to read the head only, not while the index is made.
- The gain of the worker is measured here on a throttled cloud machine, to confirm on the server.
