# Checks before a deploy

The `neithly-studio check` command finds problems before you push or deploy.

## Checking your code

`neithly-studio check` reads the code of your working tree as the editor does and lists its problems, one per
line with its file and line. It needs no network and no key, and changes nothing.

```bash
pnpm neithly-studio check
```

Errors (a workflow declared twice, say) make it exit with 1; warnings are shown and do not fail it. It
exits with 2 if the folder cannot be read. `--json` prints the same as JSON, for a CI, and `--root
<folder>` reads another folder than the current one.

## Checking an environment before you deploy

`neithly-studio check --env <environment>` compares the code you are about to deploy with what runs there. It
reads your working tree and the admin API of the environment, and changes nothing.

Say where the environment runs in `neithly-studio.json`, at the root of the repository: the address of each
application of `apps/`. It holds no key.

```json
{
  "environments": {
    "staging": {
      "applications": {
        "api": "https://api.staging.example.com",
        "billing": "https://billing.staging.example.com"
      }
    }
  }
}
```

The admin key of the environment (`ADMIN_API_KEY`) goes in the variable `NEITHLY_STUDIO_KEY_<NAME>`, here
`NEITHLY_STUDIO_KEY_STAGING`. Then, from the tool's repository:

```bash
NEITHLY_STUDIO_KEY_STAGING=… pnpm neithly-studio check --env staging
```

It says, for each application, the variables its `.env.example` expects that the environment has no
value for (by name only, as on the dashboard), and the unfinished runs that a deployment would leave
**blocked · version missing**: runs of a version of a workflow whose code is no longer in `apps/`.
Keep that version beside the new one, as the editor does, or cancel those runs first. Runs already
blocked are listed too, and do not fail the check.

| Exit code | Means                                                                                                      |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| 0         | Nothing in the way of a deployment                                                                         |
| 1         | A deployment would break something: variables missing, or runs left without their code                     |
| 2         | Something could not be checked (an application does not answer, or is too old), or the command was misused |

`--json` prints the same as JSON, for a CI. `--root <folder>` reads another folder than the current one.
