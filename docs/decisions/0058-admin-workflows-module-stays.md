# 0058. The workflows module of a generated API stays in the app

Status: accepted

## Context

The backlog item ED-7 (#498) asked to split the `admin` folder of a generated project and to move
its `workflows` folder (the `operationOf` decorator and the module) into a package. The split is
done: `admin/` holds the core, `data/`, `process/` and `test-mode/`.

## Decision

The `workflows` folder stays in `apps/api/src/workflows` of the generated project. The module
reads the application's own `DB`, `ENV`, `IDENTITY` and `VALKEY` tokens, and the code the model
writes imports the decorator by its path (`#src/workflows/workflow.decorator`). A package would
have to receive these tokens from the app, and every generated import would change, for no gain:
the engine itself already lives in the project's `packages/workflow`, and the platform has only
that one engine (ADR 0056).

## Consequences

#498 is closed with the split of `admin/` alone. A package can be reconsidered if a second
application kind needs the same module.
