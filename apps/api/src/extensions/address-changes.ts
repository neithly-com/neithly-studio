import { normalRoute } from "@repo/element-index";
import { SDK_FOLDER } from "@repo/extensions/apply";

/** An extension of the project whose routes answer at another address once the runtime is rewritten. */
export type AddressChange = { extension: string; routes: number; before: string; after: string };

/**
 * The extensions already in the project whose addresses change with this operation. The routes of
 * an extension follow the prefix of the project, so rewriting the copy of the runtime of a project
 * that has a prefix moves every one of them under it: said before, since the applications that call
 * them must follow. Nothing changes without a prefix, nor when the runtime is not rewritten.
 * `added` is the extension this operation adds: it has no address yet to say.
 */
export function addressChanges(
  extensions: Readonly<Record<string, { baseAddress?: string; routes: readonly unknown[] }>>,
  options: {
    prefix: string | null;
    rewritten: boolean;
    /** The extensions this operation adds or removes: no address of theirs to say. */
    except?: readonly string[];
    nameOf: (slug: string) => string;
  },
): AddressChange[] {
  const { prefix } = options;
  if (prefix === null || !options.rewritten) return [];
  return Object.entries(extensions).flatMap(([slug, locked]) =>
    options.except?.includes(slug) || locked.routes.length === 0
      ? []
      : [
          {
            extension: options.nameOf(slug),
            routes: locked.routes.length,
            before: normalRoute(locked.baseAddress ?? ""),
            after: normalRoute(prefix, locked.baseAddress ?? ""),
          },
        ],
  );
}

/**
 * Whether an operation rewrites the copy of the runtime that the project holds: its routes file,
 * which carries the rule of the prefix, is among the files that change and was already there.
 */
export function runtimeRewritten(
  changes: readonly { path: string; content: string | null }[],
  existing: ReadonlySet<string>,
) {
  const routes = `${SDK_FOLDER}/src/nestjs/extension-routes.ts`;
  return changes.some(
    (change) => change.path === routes && change.content !== null && existing.has(change.path),
  );
}
