import { sameRepository } from "@repo/schemas";

import type { ExtensionItem, Marketplace } from "#src/api/generated/api.schemas";

/** An extension as the marketplace lists it. */
export type MarketplaceItem = Marketplace["extensions"][number];

/**
 * What the marketplace says of an installed extension: not listed (imported by its address), or
 * listed with its version revoked. Nothing while the marketplace is not read.
 */
export function listingOf(extension: ExtensionItem, marketplace: Marketplace | undefined) {
  if (marketplace === undefined) return undefined;
  const listed = marketplace.extensions.find(
    (item) =>
      item.key === extension.id &&
      sameRepository(item.repository, extension.source.repository) &&
      item.path === extension.source.folder,
  );
  if (!listed) return { listed: false, revoked: false } as const;
  const revoked = listed.versions.some(
    (version) => version.version === extension.version && version.revoked,
  );
  return { listed: true, revoked, offered: listed.offered } as const;
}
