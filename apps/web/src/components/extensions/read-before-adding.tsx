import { ExternalLink, Info } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionItem } from "#src/api/generated/api.schemas";
import { communityOf } from "#src/components/extensions/community-notice";
import type { MarketplaceItem } from "#src/components/extensions/listing";
import { type FoldItem, FoldList } from "#src/components/fold-list";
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
}: {
  extension: ExtensionItem;
  /** The listing, when its author or the registry says it is not maintained. */
  unmaintained: MarketplaceItem | undefined;
  community: boolean;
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
  if (said !== null && said !== undefined) {
    items.push({
      key: "maintenance",
      name: t("maintenance.title"),
      alert: true,
      note: (
        <span role="alert">
          {said.since === undefined
            ? t(`maintenance.by.${said.by}`)
            : t(`maintenance.by.${said.by}On`, {
                date: day(`${said.since}T12:00:00Z`, timeZone, { long: true }),
              })}
          {said.message !== undefined && <> {t("maintenance.quote", { message: said.message })}</>}{" "}
          {t("maintenance.stillWorks")}
        </span>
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
