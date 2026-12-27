# PDF manuals

The tool has public PDF manuals, made from Markdown pages of this repository so that they follow the code:
a page changes with the pull request that changes what it says.

| Manual                        | Pages                    | For                          |
| ----------------------------- | ------------------------ | ---------------------------- |
| Architecture and how it works | `docs/pdf/architecture/` | Developers who meet the tool |

The user guide is built the same way, from `docs/user`, in its own pull request.

## Build

```bash
pnpm pdf                  # dist/pdf/neithly-studio-architecture.pdf
PDF_VERSION="Release 2026.12.27" pnpm pdf
```

The version on the cover is the last tag (`git describe`), or `PDF_VERSION`. `CHROMIUM_PATH` points
to another Chromium than the one Playwright downloads.

How it works: `scripts/pdf/build.ts` reads `manual.json`, renders each page with `react-markdown` and
`remark-gfm` (the Markdown of the console), adds the cover, the contents and the stylesheet
`scripts/pdf/style.css`, and prints it with Chromium. The fonts are those of the console (Geist). The
contents give the page of each chapter: each chapter is printed alone to count its pages, and the total
is checked against the whole PDF.

## Release

The release makes the manuals and attaches them to its GitHub Release (`.github/workflows/manuals.yml`,
called by `release.yml`): nobody runs `pnpm pdf` for a release. A failure of that job does not stop
the release; run the job again alone ("Re-run failed jobs"), or start **Manuals** by hand from Actions,
which only keeps the PDFs as artifacts. The same workflow runs on a pull request that touches
`docs/pdf`, `scripts/pdf` or itself, so a broken page shows before the release. The README links
`releases/latest/download/neithly-studio-architecture.pdf`, which always leads to the newest release.

## Write a page

- A chapter is `NN-name.md`, listed in `manual.json`. The build fails on a page the list leaves out, a
  page it lists that is missing, a link that is neither another chapter nor an address of the web, and
  a figure that does not exist.
- First line `# Title`, then one italic paragraph that starts `*In short:`.
- A figure is `![Caption.](figures/NN-name.svg)`: the text between brackets is its caption. A
  screenshot of the user guide is reused with `../../user/images/en/name.webp`. Draw figures in the
  palette of the other ones, with fonts set by `font-family`, and look at each one rendered.
- A callout is a quote that starts with `**Note**`, `**Warning**` or `**Tip**`.
- Everything is public, in English, with no person's name. Say a word the first time with its meaning;
  the glossary (`10-glossary.md`) comes last.
