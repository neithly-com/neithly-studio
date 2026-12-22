# 0061. The images of a project live in the database

Date: 21 December 2026. Status: accepted.

## Context

The owner asked (R40 of the 21 Dec feedback) that the banner of a project be an image, not one of ten
colours, and that its icon may be an image too. Something has to keep the bytes.

## Decision

Two small images per project (a banner up to 2 MB, an icon up to 256 KB) are kept in a table of their
own, `project_images`, as `bytea`, and served by `GET /projects/:id/images/:kind` with an ETag.

- **Not in the repository of the project.** The repository is the user's code; an image set from the
  settings is a property of the project in the tool, not a file of the user's product.
- **Not in a file store or an object store.** The tool is one image with one Postgres (ADR 0021): a
  volume path or a bucket is one more thing to install, back up and move. Two images of at most 2.3 MB
  per project are cheap in a database that is backed up already (the updater saves `/data`).
- **Not a column of `projects`.** The list of the projects is read at every page; it must never read
  the bytes. It learns that an image exists from `bannerImageAt` and `iconImageAt`, which are also the
  version in the address of the image, so a changed image renews the cache of the browser.
- **JSON with base64, not multipart.** The body limit of the API already takes 12 MB, and the zod
  schemas, not a parser, say what is refused.
- **PNG, JPEG, WebP and GIF; never SVG.** An SVG can carry a script and is served from the origin of
  the console. The type is read from the first bytes, not trusted from the form; the answer carries
  `nosniff` and a sandboxing CSP. The signature is all that is checked: a file that starts like a
  PNG and holds something else (a polyglot) passes, and only the stored `Content-Type`, `nosniff` and
  the CSP sandbox keep it harmless. The image is never decoded or resized by the tool.

## Consequences

A migration that only adds a table (no existing row is touched). A project deleted drops its images
(`ON DELETE CASCADE`). Larger or more images, or images shared between projects, would call for an
object store: this ADR would be replaced then.
