import { existsSync } from "node:fs";
import nodeModule from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Lets a package of the shared store find the packages it uses without declaring them.
 *
 * With a store of its own, a project has every package in `node_modules/.pnpm/node_modules`, above
 * the packages themselves: Node, climbing from one of them, finds there what its manifest forgets
 * (drizzle-kit asks for `pg` and never says so). A package of the shared store (ADR 0095) is
 * outside the project, and Node climbs elsewhere: the import fails, and with it the tests of a
 * project that has a database. pnpm still makes that folder in the project, for this very use.
 *
 * Loaded by Node before each command of a project (`packages/hoisted-packages.ts`), as its user:
 * it imports nothing but Node's own modules. It looks in that folder once Node has found nothing,
 * and for a package of the store only: a dependency the project's own code does not declare must
 * stay an error, as it is in production.
 */
function hoistedFolder() {
  for (let folder = process.cwd(); ; folder = dirname(folder)) {
    const found = join(folder, "node_modules", ".pnpm", "node_modules");
    if (existsSync(found)) return found;
    if (dirname(folder) === folder) return undefined;
  }
}

/** The folder of pnpm's global virtual store that holds the packages, in every address of one. */
const STORE = "/v11/links/";
/** A path, an address (`node:fs`, `file:`) or an entry of `imports`: not the name of a package. */
const NOT_A_PACKAGE = /^[./#]|^[a-z]+:/;

/** Nothing found, by `import` and by `require`. A package found that refuses a path stays an error. */
const NOT_FOUND = ["ERR_MODULE_NOT_FOUND", "MODULE_NOT_FOUND"];

const folder = hoistedFolder();
// A project may name an older Node, which has no hook: it runs as it did.
if (folder && "registerHooks" in nodeModule) {
  const parent = join(folder, "_.js");
  const parentURL = pathToFileURL(parent).href;
  const required = nodeModule.createRequire(parent);
  nodeModule.registerHooks({
    resolve(name, context, next) {
      try {
        return next(name, context);
      } catch (error) {
        const missing = NOT_FOUND.includes((error as NodeJS.ErrnoException).code ?? "");
        if (!missing || !context.parentURL?.includes(STORE) || NOT_A_PACKAGE.test(name)) {
          throw error;
        }
        try {
          // Node 22 gives a `require` the folder of its own module, whatever the context says.
          return context.conditions.includes("require")
            ? next(required.resolve(name), context)
            : next(name, { ...context, parentURL });
        } catch {
          // Not there either: the failure of the package itself, which names who asked.
          throw error;
        }
      }
    },
  });
}
