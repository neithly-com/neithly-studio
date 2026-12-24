import { Link } from "@tanstack/react-router";
import { ArrowRight, Hourglass, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Consequence } from "#src/components/confirmation";
import { monthsSince, type MarketplaceItem } from "#src/components/extensions/listing";
import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { extensionLink } from "#src/lib/links";

/**
 * The chips of an extension that is not maintained, for the row of chips of a card (ADR 0091):
 * what its author or the registry said, in amber, with the one to use instead; else, apart and
 * neutral, what the tool sees by itself, which is a hint and never a declaration.
 */
export function MaintenanceChips({ item }: { item: MarketplaceItem | undefined }) {
  const { t } = useTranslation("extensions");
  if (item === undefined) return null;
  if (item.maintenance !== null) {
    return (
      <>
        <li className="inline-flex items-center gap-1 rounded-md bg-status-waiting/10 px-1.5 leading-5 font-medium text-status-waiting">
          <TriangleAlert aria-hidden className="size-3" />
          {t("maintenance.chip")}
        </li>
        {item.replacement !== null && (
          <li>
            <Tooltip
              content={t("maintenance.replacementHint", {
                name: item.replacement.name,
              })}
            >
              <span className="inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 leading-5 text-muted-foreground">
                <ArrowRight aria-hidden className="size-3" />
                {item.replacement.name}
              </span>
            </Tooltip>
          </li>
        )}
      </>
    );
  }
  if (item.signals.incompatible) {
    return (
      <li className="inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 leading-5 text-muted-foreground">
        <Hourglass aria-hidden className="size-3" />
        {t("maintenance.incompatible")}
      </li>
    );
  }
  if (item.signals.stale) {
    return (
      <li className="inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 leading-5 text-muted-foreground">
        <Hourglass aria-hidden className="size-3" />
        {t("maintenance.stale", {
          count: monthsSince(item.signals.lastRelease),
        })}
      </li>
    );
  }
  return null;
}

/** The small amber mark beside the name and version in the header of its page. */
export function MaintenanceTag({ item }: { item: MarketplaceItem | undefined }) {
  const { t } = useTranslation("extensions");
  if (item === undefined || item.maintenance === null) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-status-waiting/10 px-1.5 text-xs leading-5 font-medium text-status-waiting">
      <TriangleAlert aria-hidden className="size-3" />
      {t("maintenance.chip")}
    </span>
  );
}

/**
 * The notice of an extension its author or the registry says is not maintained: who said it and
 * when, what they wrote, the one to use instead, and how many applications of the project use it.
 * Shown on its page and where it is added; nothing it says stops anything.
 */
export function MaintenanceNotice({
  item,
  project,
  uses = 0,
  action = true,
}: {
  item: MarketplaceItem;
  project: string | undefined;
  /** How many applications of the project use it already. */
  uses?: number;
  /** The button to its replacement: off where the dialog draws its own. */
  action?: boolean;
}) {
  const { t, i18n } = useTranslation("extensions");
  const said = item.maintenance;
  if (said === null) return null;
  return (
    <Consequence tone="warning" alert title={t("maintenance.title")}>
      <div className="flex flex-col gap-1">
        <p>
          {said.since === undefined
            ? t(`maintenance.by.${said.by}`)
            : t(`maintenance.by.${said.by}On`, {
                date: new Intl.DateTimeFormat(i18n.language, {
                  dateStyle: "long",
                }).format(new Date(`${said.since}T12:00:00Z`)),
              })}
          {said.message !== undefined && <> {t("maintenance.quote", { message: said.message })}</>}
        </p>
        <p className="text-muted-foreground">{t("maintenance.stillWorks")}</p>
        {uses > 0 && <p>{t("maintenance.uses", { count: uses })}</p>}
        {action && item.replacement !== null && (
          <div className="pt-1.5">
            <Button
              size="sm"
              render={
                <Link
                  {...extensionLink(item.replacement.key, {
                    project,
                    view: "discover",
                  })}
                />
              }
            >
              {t("maintenance.see", { name: item.replacement.name })}
            </Button>
          </div>
        )}
      </div>
    </Consequence>
  );
}
