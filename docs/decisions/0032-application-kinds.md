# 0032. Kinds of application: a platform open to any language

Date: 19 December 2026. Status: accepted on 19 December 2026 (the owner validated the plan "Ouvrir
le cœur à tout langage" as is). Changes ADR 0017 on one point: the type of an application is its
family, and a kind, read from `@repo/extensions`, says what it can do. Steps 1 to 3 of 5 are built;
the others come in their own pull requests.

## Context

The owner wants the core of the platform to take any language and any framework, with a Python API
as the first test, and the addons of later (other kinds of application, blocks of workflows,
presets) in mind. Their notes also ask for Express, Next.js and Discord.js, and for the console to
say the exact kind of an application ("API (NestJS)") with its folder.

Today an application is an `api` or a `web`, and NestJS is written in many places:

- the folders of `apps/` are recognised by their dependencies, in the API of the tool;
- the executor installs with pnpm, builds with Turborepo, starts `node dist/main.js` and migrates
  with `node dist/migrate.js`;
- the editor's language server is `tsc --lsp`, and `@repo/element-index` reads TypeScript only;
- the generator has one model of application, the NestJS API of `base/apps/api`;
- about fifty places of the API, the reader of the environments and the console test
  `type === "api"` to mean "it serves the admin API".

What a platform needs of an application is already free of its language: the admin API,
`/admin/v1` (ADR 0020, 0022, 0027), and the `wf.instances` table.

## Decision

### A kind is an entry of a registry

`packages/extensions`, browser-safe and without dependency, describes each kind: its identifier, its
name, its family (`api`, `web`, later `bot`, `mobile`…), its language, what it can do, and how its
folder is recognised. NestJS and Vite are its first two entries.

### The platform asks what an application can do

A place that needs to know whether an application serves the admin API asks `servesAdmin` (or
`familyCan(family, "admin")`), not whether it is an `api`. As long as only the family is kept, a
family can do what all its kinds can. The display (icon, "API" or "Web") still goes by the family.

### The steps

1. **This ADR, the registry, and the places that asked the type** (no change of behavior).
2. **The contract of the admin API**: an OpenAPI in the repository, what each application can do
   said in `GET /admin/v1/meta`, and tests of the contract any application can be played against.
3. **The executor runs the commands of the kind** rather than `node dist/main.js`; the single image
   gets Python 3.12 and uv.
4. **FastAPI**, a guest (below): its kind and its model in the generator (4a), then "New
   application" and `pyright` in the editor (4b). Keeping the kind with the application takes a
   migration that moves rows, written by hand: it needs the owner's approval (ADR 0017).
5. **The console**: "API (FastAPI)" and the folder of each application, its tabs by what it can do,
   the user documentation.

### TypeScript is native, the other languages are guests (19 December 2026)

The owner feared a "gas factory": every language at the depth of TypeScript would multiply the
models, the shared libraries, the engine, the reading of the code by the editor and their tests.

- **Native: TypeScript.** The whole tool: the visual editor, the workflows, the tables, the
  generator, the shared packages (`db`, `workflow`, `env`, `logger`). Express, Next.js or
  Discord.js would be kinds of this level.
- **Guest: any other language.** The tool recognises the application, builds it, runs it in Dev and
  watches it through the features of the admin API it lists. It brings its own libraries in its
  folder (SQLAlchemy for FastAPI), not a package of the project per language. It talks to the rest
  over HTTP and the events, and uses the same Postgres.
- **The tables stay those of `packages/db`**, and their migrations the only ones: a guest reads them
  from Postgres as it starts (SQLAlchemy's automap), rather than declaring them again.
- **Set aside**: a library generated per language, and workers of the engine in other languages;
  taken up only for a need that shows.

### What is left for later

- **Workflows in Python**: the engine is TypeScript. A workflow calls a Python API through an HTTP
  step in the meantime.
- **The flowchart and the forms for Python**: the editor shows its code, with the language server.
- **The loader of addons**: an addon will give entries of the registry; only their shape is set
  now.

## Step 2: the contract of the admin API (19 December 2026)

- **The contract is the schemas of `@repo/schemas`** (`admin.ts`), which the platform reads every
  answer with. A separate OpenAPI file would be a second copy to keep in step; each API of the tool
  still serves its own OpenAPI.
- **Revision 20 lists every feature served**, those of revision 0 included (`runs`, `workflows`),
  and adds `explicit` to say so. An app of another kind lists only what it serves: an API without
  workflows serves `meta`, `meta.app`, `metrics`, `logs`, `explicit`, whatever its revision.
- **The platform asks `servesFeature`**, not the revision: an app without `explicit` (an API of the
  tool before revision 20) still serves its runs and its workflows without saying.
- **The runs of an environment are read through an API that serves them**, the highest revision
  first as before: an API of a higher revision that serves no runs is not the reader.
- **The health gives the features of each API**, and the console reads its measures and its log by
  them; one it does not serve says so, without asking to update the code of the tool.
- **`checkAdminContract`** of `@repo/environment-reader` plays the contract against any app through
  a GET it is given: its meta, then the route of each feature it lists, read with its schema. The
  FastAPI model of step 4 is tested with it.

## Step 3: the executor runs what the kind says (19 December 2026)

- **A kind says how Dev runs it** (`run` in `@repo/extensions`): the file its build leaves, the
  command that starts it, and the one that migrates the project with the file it needs. `node` is
  the executor's own Node. NestJS: `dist/main.js`, `node dist/main.js`, `node dist/migrate.js`.
- **The executor reads the kind of each application of Dev from its folder** (`runOf`), with the
  same recognition as the API: the deploy it is given does not change. A folder whose kind it
  cannot tell runs as every API ran before, as NestJS.
- **The single image has Python and uv**: the `python3` of its Debian and uv from its official
  image, with `UV_PYTHON_PREFERENCE=only-system` and `UV_PYTHON_DOWNLOADS=never`, so that a
  project never downloads a Python. A process of Dev gets nothing of the executor's environment:
  the FastAPI kind passes what uv needs in step 4.
- **Building stays with the project**: Turborepo runs the `build` script of each application, so
  a Python application's `package.json` calls uv there (step 4). The install and the build of the
  executor do not change.

## Step 4a: the FastAPI kind and its model (19 December 2026)

- **A guest is named by its `package.json`**: `"nocode": { "kind": "fastapi" }`. That file only
  gives Turborepo its scripts (`build`: `uv sync`, `dev`, `test`, `lint`), which call uv; its
  dependencies are in its `pyproject.toml`. `kindOfManifest` takes the kind named before the
  dependencies, for the API and the executor alike; a guest is never told by its dependencies.
- **Dev starts it with `uv run --no-sync python -m app`**, which serves it on `PORT`; its build
  leaves `.venv/pyvenv.cfg`. It has no migration of its own.
- **The model, `base/apps/fastapi`** (since moved to `app-kinds/fastapi/model` of
  `neithly-com/nocode-platform-extensions`) (`guestApplicationFiles` of the generator): `/health`; the admin
  API at revision 20 listing `meta`, `meta.app`, `meta.instance`, `meta.commit`, `logs` and
  `explicit`, behind `ADMIN_API_KEY`, open to the console from a browser in development; its log in
  JSON lines on the standard output, the last 2,000 kept for `/admin/v1/logs`; the tables through
  SQLAlchemy's automap; its tests with pytest, ruff.
- **Not yet**: `metrics` (the measures of a Python process differ from those of Node: what to show
  is to decide), the registration in `wf.instances`, "New application" (4b).

## Step 4b: "New application" makes a FastAPI app (19 December 2026)

- **The request names a model**: `kind` of `createApplicationSchema`, `nestjs` or `fastapi`
  (`NEW_APPLICATION_KINDS`), `nestjs` when absent, as before there was a choice. The dialog offers
  both, NestJS first.
- **The kind is not stored**: the row keeps the family, `api`; the kind stays where the code says
  it, the `package.json` of the folder, read again at each read like the family. No migration.
- **A guest's model is its folder as it is**: no `turbo.jsonc` that orders its tests after those of
  the other apps, since its own do not touch the database of the tests. Its `.env.example` gives
  its `PORT`, which the dialog reads to offer the next free port, and the `ADMIN_API_KEY` that
  `pnpm bootstrap` fills in.
- **Not yet**: the language server of Python in the editor, the kind shown in the console (5).

## Step 5: the console names the kind (19 December 2026)

- **The read of the folders says each kind**: `kinds` of `ApplicationsRead`, the id of the kind of
  each application whose folder it found, by its id. Read from the code at each read, as decided
  in 4b; an application whose folder no read found has none.
- **The console shows it beside the family** ("API · FastAPI", "Web · Vite"), on the page of an
  application and in the table of the project, and the folder as `apps/<folder>`.
- **The tabs follow what the app serves**: an app that lists its features without `workflows` has
  no tab Workflows; its address for that tab shows its overview. Performance and Logs already
  followed `metrics` and `logs`.
- **The FastAPI model serves its OpenAPI document at `/docs-json`**, where the platform reads the
  routes of every API: its tab Routes works as a NestJS one's.
- **Not yet**: the language server of Python in the editor; what the overview shows of an API with
  no runs (today the sentence that says its runs are not counted).

## A guest measures what both languages have (20 December 2026)

- **`metrics` in the FastAPI model**: its requests by route as declared (`/orders/{id}`), their
  errors and durations in the bounds of OpenTelemetry, its memory (RSS) and its share of one core,
  by minute and by hour, as the APIs of the tool measure them.
- **The heap and the event loop are Node's**: `heapUsed` and `eventLoopP50`/`eventLoopP99` are
  optional in the measures, and the console draws only what an app gives.
- **No row in `wf.instances`** for a guest: it runs no workflow (decided with the owner: a guest
  starts one by calling an API of the tool over HTTP).

## Guests come from extensions (20 December 2026)

The tool should not hold every language: a guest is an **extension**, the one format for whatever
the tool may be extended with later, imported for the whole instance (later from a public GitHub
repository and its folder; a marketplace may come long after).

- **An extension is a folder** with an `extension.json`: its `id`, `name`, `version` and `type`.
  The first type is `app-kind`: its family, its language, its capabilities and how it runs
  (`run`), as a built-in kind says them. Its `model/` folder, if any, is what "New application"
  writes. `@repo/extensions/extension` validates it (`extensionSchema`) and `ExtensionStore` of
  `@repo/extensions/store` adds its kind to the built-in ones; an extension that does not parse,
  or takes a known id, is left out and logged, and the tool starts without it.
- **Built in: NestJS and Vite**, the tool's own. FastAPI is the first extension; the tool ships
  none since ADR 0036 ("The tool ships no extension"): it is imported from
  `neithly-com/nocode-platform-extensions`.
- **`GET /app-kinds`** says the kinds the instance knows, built in or not, and which "New
  application" can make: the console names an application and offers its models from it, never
  from a list of its own. `kind` of `createApplicationSchema` is any id the API knows.
- **An application whose extension is gone** is of no kind: named by its family alone, left out
  of Dev, which says so in its deploy rather than run it as a NestJS API (ADR 0036).

## The languages of the extensions are out of the image (20 December 2026)

An instance that runs no Python should not carry it: the image holds Node and pnpm, the tool's
own, and nothing of a guest's language.

- **An `app-kind` extension lists its `toolchain`**: each tool by its name and version, the
  variables its commands get, and for each platform (`linux-x64`, `linux-arm64`, `darwin-arm64`…)
  a `.tar.gz` over https, its SHA-256 and the folder of its programs inside it. FastAPI needs
  Python (python-build-standalone) and uv, which keeps to that Python
  (`UV_PYTHON_PREFERENCE=only-system`, `UV_PYTHON_DOWNLOADS=never`).
- **The executor installs a tool on first need**: before a command of a checkout whose `apps/`
  holds an application of the kind, into `TOOLCHAINS_DIR` (`/data/toolchains` in the image),
  under its name and version, checked, unpacked beside its place then moved there whole. It is
  kept for every project and every restart, and downloaded once when several jobs ask at once.
  An archive that is not the one named installs nothing, and the step fails saying so.
- **The commands get its programs first on their PATH**, with its variables: the install, the
  checks, the build and Dev. On a platform the extension does not list (Windows, for now), they
  find the tool on the PATH of the machine, as before.
- **An instance offline** cannot install a tool it lacks: a guest's build fails there with the
  download that failed. A copy of the tools in the volume is the way round, not the image.

## Extensions are imported from GitHub (20 December 2026)

An extension comes from a folder of a public GitHub repository, installed for the whole instance
by whoever administers it; the console shows them in cards, as a marketplace will later.

- **The installed extensions live in `EXTENSIONS_DIR`** (`/data/extensions` in the image, written
  by the API, read by the executor), one folder per id, with a `.source.json`: the repository, the
  folder, the ref and the commit it came from. `ExtensionStore` of `@repo/extensions/store` reads
  them, and again when the folder changes: no restart.
- **`GET /extensions/sources?repository=`** reads a repository at its latest tag (else its default
  branch, or the `ref` asked) through the GitHub API and its `.tar.gz`, and says each folder that
  holds an `extension.json`, with why one cannot be installed: it does not parse, its id is a kind
  of the tool's own, or an extension of that id comes from another repository.
- **`POST /extensions`** installs one: copied beside its place, then moved there whole, so that
  a failed copy leaves the previous version. The same id from the same repository is an update:
  the applications already made keep their code, only new ones and the tools follow. An archive
  over 50 MB, or a folder that holds a symbolic link, is refused.
- **`DELETE /extensions/:id`** removes one, refused while an application of a project uses it
  (409 `in_use`). `GET /extensions` lists them with those uses, read from
  the folders of each project, and how many projects could not be read.
- **Official** is an extension from a repository of `neithly-com`;
  **community** is any other. A certified tier comes with the marketplace.
- **The console** shows them from one link, Extensions at the bottom of the sidebar: with a project
  open, those its applications use come first, then the others; with none, all of them at once. The detail of one is a side panel: what it brings, its tools, its source, the
  applications concerned, its update and its removal.

## A guest brings its language server (20 December 2026)

The Code view reads TypeScript with the project's own `tsc --lsp`; a guest's files deserve the same
help, and the server that gives it is a tool of the language, so it comes with the extension.

- **An `app-kind` extension may name a `languageServer`**: the command of a program of its
  `toolchain` that speaks the protocol on stdio, the `languageId` it reads, and the extensions of the
  files it reads. FastAPI brings Pyright (`pyright` from npm, its `langserver.index.js`), run by the
  Node of the image. A kind with a language server says how its folder is built (`run.built`).
- **One server per application**, rooted in its folder: the lsp WebSocket takes `app=<folder>`, a
  folder of `apps/` (no dot first, no slash). The server runs there with the tools of the kind first
  on its PATH and the folder's `.venv/bin` before them, so that Pyright finds the libraries the
  application installed without any setting in its code.
- **It waits for the install** like TypeScript: an application not yet built closes the connection
  with 4409; a folder whose kind has no server, or that does not exist, with 4404.
- **The console** colours `.py` and `.pyi` and opens, beside the TypeScript connection, one for the
  application of the Python file shown; the status bar names Pyright. It sends Pyright the file
  open, not the drafts of the other Python files, which it reads as committed.

## Consequences

- A new kind is an entry in `APP_KINDS` and its tests, then the steps above for what it brings.
- `APPLICATION_TYPES` of `@repo/schemas` and `@repo/db` are `APPLICATION_FAMILIES`: the column and
  the API contract do not change.
