import { CONFIG_FILE } from "#src/config";

/** What `neithly-studio --help` says. */
export const USAGE = `Usage: neithly-studio check [--root <folder>] [--json]
       neithly-studio check --env <environment> [--root <folder>] [--json]

Without --env, reads the code in the working tree as the editor does and reports its problems: the
duplicated slugs, the workflows that cannot be replayed, the declarations that do not match the
code, the tables and routes that clash. It needs no network and runs nothing.
Exit code: 0 no error (warnings do not fail), 1 at least one error, 2 the command was misused or
the folder could not be read.

With --env, compares the code in the working tree with a running environment: the variables each
application expects and has no value for, and the unfinished runs of versions the code no longer has.

  The environments and the address of each application are in ${CONFIG_FILE} at the root.
  The admin key of an environment is read from NEITHLY_STUDIO_KEY_<ENVIRONMENT> (NEITHLY_STUDIO_KEY_STAGING).

Exit code: 0 nothing breaks, 1 a deployment would break something, 2 something could not be checked
or the command was misused.

       neithly-studio extension init <folder> --id <owner/name> [--model screens|nodes|sign-in]
       neithly-studio extension build [<folder>]
       neithly-studio extension check [<folder>] [--level files|build|tests]
       neithly-studio extension add [<owner/name>] [--root <folder>] [--from <folder>]
       neithly-studio extension preview [<folder>]
       neithly-studio extension publish [<folder>] [--yes] [--dry-run]
       neithly-studio extension dev [<folder>] [--with <folder>]... [--set <name>=<value>]... [--port <port>]

For the author of an extension (ADR 0051). init starts a module in an empty folder, from
a model: a screen (screens, the default), nodes of the editor (nodes) or a sign-in. build writes
plans/<settings>.json of a module from its extension.ts and the suffixes of its files. check reads
the extension without building a project: its manifest, its description, icon, README and license,
its plans against those build writes, its permissions against what its plans do, the names gone since
the version before in its git history, which its changelog has to explain, and the functions it takes
from other extensions against their last release. It goes on in a witness project (the starter of the
tool, where the extension is installed, linted, type-checked and built), then runs the tests of the
extension: three levels, each said by name, a failure names the file and the line. --level runs one of
them. add brings what another extension shares, its types and its comments, so that you import it from
"#extensions/<owner/name>"; without a name, that of all those the code imports. --from reads it from a
folder, before it is published.
publish runs the three levels of check, then, after showing what it will do and asking (--yes skips the
question, --dry-run stops there), tags v<version>, makes the GitHub release and, the first time, opens the
pull request that lists the extension in the registry. It uses your git and gh, and publishes nothing when
a step before it fails; run it again to go on.
dev makes a test project in <folder>/.neithly-studio (an API, with pnpm), installs the extension in it as the
tool does and installs it again at each save, with the server of the project running. The extensions it
requires are installed too, from the folders beside it or --with. --set chooses the setting a plan is
for (booleans and choices), --port the port of the API (3000).
Exit code: 0 it passes, 1 it does not, 2 the command was misused or the folder could not be read.
`;
