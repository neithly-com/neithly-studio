# Screens in images

A refactor of a screen (splitting `file-pane.tsx` or `part-values.tsx`, say) changes no pixel. This is
how that is shown: the console takes a picture of each screen on one commit, and a later commit must
draw the same ones.

The pictures are of the real console in Chromium, as the console tests run it, over an example
project (`apps/web/src/screens/sources.ts`) served by MSW (`api.ts`). One picture per file kind that
`FilePane` draws, and per drawer of a step that `PartValues` fills, in the dark and the light theme
(`editor.screens.tsx`). They are not committed: they depend on the fonts and the browser of the
machine, and the same machine takes both sides.

## Run it

From `apps/web`, with Chromium installed as for the console tests:

```bash
pnpm screens:update   # on the commit before the change: takes the pictures
pnpm screens          # on the commit after: fails on any picture that differs
```

The pictures are in `.screens/` (`SCREENS_DIR` moves them), a failure leaves the three images of
Vitest (the expected one, the actual one and the difference) in `.screens/diff/`. Run `pnpm screens`
twice on the same commit to see that nothing moves by itself.

Neither command is part of `pnpm check` or of the CI of a pull request. The workflow **Screens**
(Actions, run it by hand on the branch) takes the pictures on a base (`dev` by default), then compares the
branch with them, and keeps the differences as an artifact.

## Add a screen

A new kind of file or drawer is one line in `PICTURES` (`editor.screens.tsx`), and its source in
`sources.ts` if the example project lacks it. Name what is drawn, not the component. A screen of an
extension or of the permissions is not here yet: add it once its design stops moving.
