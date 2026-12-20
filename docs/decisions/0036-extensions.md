# 0036. Extensions: one format for whatever extends the tool

Date: 20 December 2026. Status: accepted on 20 December 2026. The format and the kinds of application
it brings are built (#621), so are their tools out of the image (#624); the import from GitHub and
the settings page are not yet. The details of the first type, `app-kind`, are in ADR 0032 ("Guests
come from extensions", "The languages of the extensions are out of the image").

## Context

ADR 0032 opened the platform to any language, with FastAPI as the first guest, then Go and Django
in view. Holding each language in the code and the image of the tool does not scale: an instance
that runs no Python should not carry Python.

## Decision

- **The word is "extension"**, not "kit" nor "plugin".
- **One format, one place, one future marketplace for every type of extension.** An extension is a
  folder with an `extension.json` (`id`, `name`, `version`, `type`). The first type is `app-kind`;
  other types come in the same format.
- **Imported from a public GitHub repository and a folder in it**, for the whole instance, not per
  project. There is no repository of kits apart: the official extensions live in
  `neithly-com/nocode-platform-extensions`.
- **The tools of a language are out of the image**: the extension names them, with an archive and
  its SHA-256 per platform, and the executor installs them on first need into `/data/toolchains`.
- **A marketplace comes later**: community, official and certified extensions, each one able to be
  disabled, visible in the tool and on the public site.
- **FastAPI is the first extension**, shipped in `packages/app-kinds/extensions/fastapi` until the
  import is built.

## Rejected

- A repository `app-kits` for the languages alone: two places for what one format holds.
- Languages in the image: every instance would carry all of them.
- The optional features of the template as a type of extension: they are removed (ADR 0037).

## Consequences

- Next step: import an extension from GitHub, and a settings page (Settings › Extensions).
- A Python guest runs no workflow: it starts one by calling an API of the tool over HTTP (ADR 0032).
