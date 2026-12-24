# 0036. Extensions: one format for whatever extends the tool

Date: 20 December 2026. Status: accepted on 20 December 2026. Built: the format and the kinds of
application it brings (#621), their tools out of the image (#624), the import from GitHub and the
Extensions page (#639), and the tool shipping none (below). The details of the first type,
`app-kind`, are in ADR 0032 ("Guests come from extensions", "The languages of the extensions are
out of the image", "Extensions are imported from GitHub").
Extended by ADR 0051: manifest 2, the JSON plan of a module and the marketplace.

## Context

ADR 0032 opened the platform to any language, with FastAPI as the first guest, then Go and Django
in view. Holding each language in the code and the image of the tool does not scale: an instance
that runs no Python should not carry Python.

## Decision

- **The word is "extension"**, not "kit" nor "plugin".
- **One format, one place, one future marketplace for every type of extension.** An extension is a
  folder with an `extension.json` (`id`, `name`, `version`, `type`). The first type is `app-kind`;
  other types come in the same format.
- **The code is the package `@repo/extensions`** (`packages/extensions`): the format, the store
  and, as the first type, the kinds of application. It was `@repo/app-kinds` until it held more
  than kinds.
- **`module` is the next type planned** (#659, an idea, not built): a business block, such as
  "Stripe billing", that adds by itself functions, workflows, events, tables and nodes of the
  visual editor to a project, with its settings.
- **Imported from a public GitHub repository and a folder in it**, for the whole instance, not per
  project. There is no repository of kits apart: the official extensions live in
  `neithly-com/nocode-platform-extensions`.
- **The tools of a language are out of the image**: the extension names them, with an archive and
  its SHA-256 per platform, and the executor installs them on first need into `/data/toolchains`.
- **A marketplace comes later**: community, official and certified extensions, each one able to be
  disabled, visible in the tool and on the public site.
- **FastAPI is the first extension**, in `neithly-com/nocode-platform-extensions` (see "The tool
  ships no extension").

## Rejected

- A repository `app-kits` for the languages alone: two places for what one format holds.
- Languages in the image: every instance would carry all of them.
- The optional features of the template as a type of extension: they are removed (ADR 0037).

## Consequences

- A Python guest runs no workflow: it starts one by calling an API of the tool over HTTP (ADR 0032).

## The tool ships no extension (20 December 2026)

FastAPI was kept in `packages/extensions/extensions` until the import was built. Once it was, that
folder made two kinds of extension: one shipped, that could be neither updated nor removed, copied
beside the bundles of the API and the executor, with its own refusal (`shipped`) and its own
source; and the imported ones. Two paths for one format.

- **Every extension is imported**, the official ones included: `ExtensionStore` reads one folder,
  `EXTENSIONS_DIR`, and each extension there has its `.source.json`. A new instance knows NestJS
  and Vite; FastAPI is one import away, from `neithly-com/nocode-platform-extensions`.
- **The official extensions live in that repository**, one folder per extension in the folder of
  its type (`app-kinds/fastapi/`, later `app-kinds/django/`, `modules/…`), released by tags. Their models' own tests (pytest for
  FastAPI) run in its CI, not in the tool's.
- **The tests of the tool** read a small extension as an import leaves it,
  `@repo/extensions/fixtures` (`FIXTURE_EXTENSIONS`), never the folder of the machine they run on.
- **An id of a built-in kind** (`nestjs`, `vite`) is refused at import as `built_in`, read from
  `APP_KINDS`, never from a list of its own.
- **Dev does not guess a kind**: an application whose kind is not installed is not started, and
  the deploy says so, where it used to be run as a NestJS API.

## The tools of an extension gone are removed (20 December 2026)

A tool downloaded for an extension stayed in `TOOLCHAINS_DIR` after it was uninstalled, for good.

- **The executor removes the tools no installed extension names**, by name: `POST /v1/toolchains/prune`
  (the one route of the executor that is no project's, behind the same secret, running nothing the
  API chooses). The API asks after each install and each removal, best effort: a refusal fails
  neither, and the executor does it again as it starts, for what was removed while it was down.
- **A tool is kept by its name, whatever its version.** The virtual environment of an application
  already built points at the interpreter it was made with: removing the old one when an update
  moves to a newer would break the Dev of those applications until their next deploy. The old
  versions of a tool still named stay, a small cost; the day it is not, the build can say which
  versions it uses.
- **Only what an install leaves is removed**: a finished tool, the leftovers of an interrupted
  one. A folder with anything else in it stays, and nothing of a tool being installed is touched.

### Rejected

- Installing the official extensions on the first start: a download the administrator did not
  ask for, and the same import path written twice.

## Revision of 23 December 2026: who installs, and what an archive may hold

- Only an admin imports and removes extensions: every project of the tool gets them.
- An archive of a tool is unpacked without the owners and modes it says, and is refused when it holds
  more than files, folders and links.
