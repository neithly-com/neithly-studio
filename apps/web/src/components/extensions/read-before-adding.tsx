import { Link } from "@tanstack/react-router";
import { ExternalLink, Info } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionItem } from "#src/api/generated/api.schemas";
import { communityOf } from "#src/components/extensions/community-notice";
import type { MarketplaceItem } from "#src/components/extensions/listing";
import { type FoldItem, FoldList } from "#src/components/fold-list";
import { extensionLink } from "#src/lib/links";
import { usePreference } from "#src/lib/preferences";
import { day } from "#src/lib/time";

const link = "inline-flex w-fit items-center gap-1.5 text-primary hover:underline";

/**
 * What to read before an extension is added, as one group of lines: that its author is not the
 * tool's (its code runs in the application) and that it is no longer maintained. Nothing here
 * blocks "Continue". The community line shows only where the applications are picked.
 */
export function ReadBeforeAdding({
  extension,
  unmaintained,
  community,
  project,
}: {
  extension: ExtensionItem;
  /** The listing, when its author or the registry says it is not maintained. */
  unmaintained: MarketplaceItem | undefined;
  community: boolean;
  /** The project that adds it, for the way to what replaces an extension that is not maintained. */
  project: string;
}) {
  const { t } = useTranslation("extensions");
  const timeZone = usePreference((preferences) => preferences.timeZone);
  const items: FoldItem[] = [];
  const written = community ? communityOf(extension) : undefined;
  if (written !== undefined) {
    items.push({
      key: "community",
      name: t("community.title", { author: written.author }),
      note: t("community.body", { author: written.author }),
      end:
        written.href === undefined
          ? undefined
          : () => (
              <a href={written.href} target="_blank" rel="noreferrer" className={link}>
                <ExternalLink aria-hidden className="size-4" />
                {t("community.read")}
              </a>
            ),
    });
  }
  const said = unmaintained?.maintenance;
  const replacement = unmaintained?.replacement ?? null;
  if (said !== null && said !== undefined) {
    items.push({
      key: "maintenance",
      name:
        said.since === undefined
          ? t("maintenance.noLonger")
          : t("maintenance.since", {
              date: day(`${said.since}T12:00:00Z`, timeZone, { long: true }),
            }),
      alert: true,
      note: (
        <span role="alert">
          {said.message !== undefined && <>{t("maintenance.quote", { message: said.message })} </>}
          {t("maintenance.worksStill")}
          {replacement !== null && (
            <> {t(`maintenance.advice.${said.by}`, { name: replacement.name })}</>
          )}
        </span>
      ),
      end:
        replacement === null
          ? undefined
          : () => (
              <Link
                {...extensionLink(replacement.key, { project, view: "discover" })}
                className="shrink-0 rounded-sm px-2 text-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {t("maintenance.see", { name: replacement.name })}
              </Link>
            ),
    });
  }
  if (items.length === 0) return null;
  return (
    <FoldList
      groups={[{ id: "read", label: t("add.readFirst"), icon: Info, color: "amber", items }]}
    />
  );
}
