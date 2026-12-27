# Glossary

_In short: this is a short dictionary of the words that Neithly Studio gives a precise meaning to, in alphabetical order. A word that any developer knows is not here. Each entry is one or two sentences and points to the chapter that explains the idea in full. When a word has two senses, both are given._

## Terms

**Admin API**: the door each deployed API opens for the tool, under `/admin/v1`. Through it the tool reads and acts, and nothing else does ([chapter 4](04-projects-applications-environments.md)).

**Admin key**: the long random value that opens one environment's admin API. All the APIs of an environment share it ([chapter 4](04-projects-applications-environments.md)).

**ADR**: a numbered note in `docs/decisions` that records one choice, why it was made and what was rejected. "ADR 0021" is the file that starts with `0021` ([chapter 11](11-going-further.md)).

**API**: this manual uses the word for two things, and says which. "The API" alone is the tool's own server, the console's one door. "An API" is an application of a project that answers requests ([chapter 4](04-projects-applications-environments.md)).

**API key**: a secret that lets a program act with the rights of one account. It is shown once ([chapter 8](08-security.md)).

**API piece**: the shared files a project gets with its first API, beyond the core: its admin module, build setup, logging and variables ([chapter 5](05-the-generated-project.md)).

**App-kind**: the type of extension that adds a new kind of application, with its model and its tools ([chapter 7](07-extensions.md)).

**Application**: one folder of `apps/` in a project, and the unit that an environment holds or does not hold. An API and a website are both applications ([chapter 4](04-projects-applications-environments.md)).

**Base**: the working monorepo, with placeholders, that sits in the source of the tool and from which every project is copied ([chapter 5](05-the-generated-project.md)).

**Capability**: the name of a service that an extension gives or needs, written with a version, such as `auth.user@1` ([chapter 7](07-extensions.md)).

**Catalogue of kinds**: the single list in the tool's code that says what each kind of application is and what the tool may do with it. It is not the registry of extensions ([chapter 4](04-projects-applications-environments.md)).

**Core and pieces**: the core is the small set of root files every project starts with. A piece is a larger part (the API, the database, the engine, signed-in users) that arrives only when something needs it ([chapter 5](05-the-generated-project.md)).

**Deployment**: the fact that an application is placed in an environment. It is one row with an address, and no row means that the environment does not hold the application ([chapter 4](04-projects-applications-environments.md)).

**Desktop application**: the console in a window of its own. It reads Local, which a browser cannot ([chapter 9](09-backup-and-updates.md)).

**Dev**: the environment the tool itself runs from the `dev` branch of a project, shared by everyone who works on it ([chapter 4](04-projects-applications-environments.md)).

**Dispatcher, worker and catch-up task**: the three duties of the workflow engine. One delivers events, one executes the steps of a run, and one finds what is due or lost, such as a sleep that ended ([chapter 6](06-workflows-and-runs.md)).

**Draft**: a change made in the editor and kept in the tool's database until you commit it ([chapter 1](01-overview.md)).

**Engine**: the code that runs workflows. It lives in each generated project, not in the tool ([chapter 6](06-workflows-and-runs.md)).

**Environment**: one of the four places where a project's applications run: Local, Dev, Staging, Production ([chapter 4](04-projects-applications-environments.md)).

**Execution server**: the tool's second server. It alone reads or runs the code of your projects, and only the API may call it ([chapter 3](03-console-api-and-execution-server.md)).

**Extension**: a folder of code with an `extension.json` that adds a language, a sign-in method or other abilities to the tool ([chapter 7](07-extensions.md)).

**Family**: the group an application belongs to: API or website. The kind names the framework within it ([chapter 4](04-projects-applications-environments.md)).

**Guard**: a check of the supervisor made before anything starts, so that two containers or an old image cannot damage the data ([chapter 9](09-backup-and-updates.md)).

**Guest**: an application in a language other than TypeScript. The tool builds, runs and watches it like the others ([chapter 4](04-projects-applications-environments.md)).

**Hook point**: a named and versioned place of a project, such as `api.routes@1`, where an extension may plug code ([chapter 7](07-extensions.md)).

**Idempotency key**: a value that stays the same across the tries of one piece of work, so that a repeat can be recognised and done once ([chapter 6](06-workflows-and-runs.md)).

**Journal**: the record of each finished step of a run, which lets a resumed run skip what is done ([chapter 6](06-workflows-and-runs.md)).

**Kind**: which framework an application uses, such as NestJS, Vite or FastAPI. Not to be mixed with the type of an extension ([chapter 4](04-projects-applications-environments.md)).

**Lease**: the time a worker holds a run. If the worker dies, the lease runs out and another takes over ([chapter 6](06-workflows-and-runs.md)).

**Local**: the environment on your own computer, read only by the desktop application, with a key that application keeps ([chapter 4](04-projects-applications-environments.md)).

**Manifest**: the `extension.json` file, where an extension states what it is, what it asks for and what it touches ([chapter 7](07-extensions.md)).

**Module**: the type of extension that brings ready-made code to add to applications ([chapter 7](07-extensions.md)).

**Not connected**: the mark of an application with no public address. The tool sends it nothing ([chapter 4](04-projects-applications-environments.md)).

**Not listed**: the mark of an extension imported from its GitHub address instead of the registry, so without the registry's checks ([chapter 7](07-extensions.md)).

**Official**: an extension of the `neithly-com` organisation whose listing the tool checks against a signature ([chapter 7](07-extensions.md)).

**Project**: one git repository built in the tool, with its applications and its four environments ([chapter 4](04-projects-applications-environments.md)).

**Protected**: an environment whose branch the editor does not change and where an action asks for the environment's name. Staging and Production are by default ([chapter 4](04-projects-applications-environments.md)).

**Registry**: the public list of available extensions. It holds one small file per extension and no code ([chapter 7](07-extensions.md)).

**Remote**: a copy of a project's repository at a git host. Without one, the tool's volume holds the only copy ([chapter 9](09-backup-and-updates.md)).

**Replay**: how the engine resumes a run: the method starts again from the top and each recorded step answers from the journal ([chapter 6](06-workflows-and-runs.md)).

**Role**: what an account may do: admin, developer or reader ([chapter 8](08-security.md)).

**Run**: one execution of a workflow, with its own input, status and journal ([chapter 6](06-workflows-and-runs.md)).

**Screen**: a page that an extension adds to the console, described as data so that no extension code runs there ([chapter 7](07-extensions.md)).

**Sealed**: stored encrypted and tied to its purpose, so that a key cannot be moved to another address ([chapter 8](08-security.md)).

**Secret column**: a column whose value the tool never returns in its screens, API or assistant tools ([chapter 8](08-security.md)).

**Service (of the image)**: one of the five programs the supervisor starts ([chapter 2](02-the-single-image.md)).

**Service (of an extension)**: something an extension asks the project to do, such as send an e-mail, without knowing who does it ([chapter 7](07-extensions.md)).

**Staging and Production**: the two environments you host yourself. The tool reads them and deploys neither ([chapter 4](04-projects-applications-environments.md)).

**Step**: the unit of work of a workflow whose result is recorded ([chapter 6](06-workflows-and-runs.md)).

**Supervisor**: the program that starts the five services of the image in order and restarts any that stops ([chapter 2](02-the-single-image.md)).

**Table type**: an extension's description of the columns it needs, by its own names, so that it can work on a table you already have ([chapter 7](07-extensions.md)).

**Trigger**: what starts a workflow: a request, an event or a schedule ([chapter 6](06-workflows-and-runs.md)).

**Type (of an extension)**: `app-kind` or `module`, written in the `kind` field of its manifest ([chapter 7](07-extensions.md)).

**Updater**: the optional second container that replaces the tool by a newer image, because only it holds the Docker socket ([chapter 9](09-backup-and-updates.md)).

**Version (of a workflow)**: a number that goes up when a change would break runs under way, so that they keep the old code ([chapter 6](06-workflows-and-runs.md)).

**Volume `/data`**: the one folder that holds everything the tool keeps, and so the one thing to back up ([chapter 2](02-the-single-image.md)).

**Website**: an application of the web family, such as one built with Vite. The tool keeps it with the code and watches its address ([chapter 4](04-projects-applications-environments.md)).

**Workflow**: code written as steps that the engine can stop and resume, so that it survives a crash ([chapter 6](06-workflows-and-runs.md)).

## In the code

- `docs/user/README.md` the guide for people who use the tool, with the vocabulary of the console; `docs/decisions/0038-vocabulary-of-the-console.md` the words the console uses.
