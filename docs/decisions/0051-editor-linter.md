# 0051. The linter in the editor

Status: accepted, built

## Context

The editor shows the errors of TypeScript only. The project's own linter (oxlint) finds more, and
its findings were seen after a push, in the checks.

## Decision

The language-server route of the executor takes `?server=lint` and then starts the project's
`node_modules/.bin/oxlint --lsp` instead of `tsc --lsp`; a branch without it closes with
`not_installed`, as TypeScript does. The console opens that second socket beside the first for
the files of code. The linter pushes its diagnostics (`publishDiagnostics`), the console asks it
for its quick fixes (`textDocument/codeAction`) and draws both kinds in one CodeMirror linter, since
two linters would overwrite each other. The text reaches the linter one second after the last
change, as it checks files and not a keystroke.

## Consequences

Two language servers per open project instead of one. ADR 0019 is otherwise unchanged.
