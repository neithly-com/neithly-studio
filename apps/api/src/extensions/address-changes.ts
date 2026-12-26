import { normalRoute } from "@repo/element-index";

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
    added?: string;
    nameOf: (slug: string) => string;
  },
): AddressChange[] {
  const { prefix } = options;
  if (prefix === null || !options.rewritten) return [];
  return Object.entries(extensions).flatMap(([slug, locked]) =>
    slug === options.added || locked.routes.length === 0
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
