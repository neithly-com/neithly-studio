import { Link } from "@tanstack/react-router";
import { ArrowRight, Hourglass, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useListMarketplace } from "#src/api/generated/api";
import type { ExtensionItem, Project } from "#src/api/generated/api.schemas";
import { Consequence } from "#src/components/confirmation";
import { useProjectNeeds } from "#src/components/extensions/dependency-set";
import {
  isUnmaintained,
  monthsSince,
  type MarketplaceItem,
} from "#src/components/extensions/listing";
import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { extensionLink } from "#src/lib/links";
import { usePreference } from "#src/lib/preferences";
import { day } from "#src/lib/time";

/**
 * The chips of an extension that is not maintained, for the row of chips of a card (ADR 0093):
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
  const { t } = useTranslation("extensions");
  const timeZone = usePreference((preferences) => preferences.timeZone);
  const said = item.maintenance;
  if (said === null) return null;
  return (
    <Consequence tone="warning" alert title={t("maintenance.title")}>
      <div className="flex flex-col gap-1">
        <p>
          {said.since === undefined
            ? t(`maintenance.by.${said.by}`)
            : t(`maintenance.by.${said.by}On`, {
                date: day(`${said.since}T12:00:00Z`, timeZone, { long: true }),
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

/** The listings of the marketplace by id (lowercase), once read: nothing while it is not. */
export function useListedById() {
  const marketplace = useListMarketplace({ query: { retry: false } });
  return useMemo(
    () => new Map(marketplace.data?.extensions.map((item) => [item.id.toLowerCase(), item])),
    [marketplace.data],
  );
}

/** The amber word after the name of an extension in a list (what it needs, what is added) when it is not maintained. */
export function UnmaintainedMark({ id }: { id: string | undefined }) {
  const { t } = useTranslation("extensions");
  const listed = useListedById().get(id?.toLowerCase() ?? "");
  if (!isUnmaintained(listed)) return null;
  return (
    <span className="ml-1.5 inline-flex items-center gap-1 text-xs font-medium text-status-waiting">
      <TriangleAlert aria-hidden className="size-3" />
      {t("maintenance.chip")}
    </span>
  );
}

/**
 * Under the notice of an unmaintained extension of the project: the extensions that need it, and
 * what removing it would do to them. Nothing when none does.
 */
export function NeededByNote({
  extension,
  listed,
  project,
}: {
  extension: ExtensionItem | undefined;
  listed: MarketplaceItem | undefined;
  project: Project | undefined;
}) {
  const { t } = useTranslation("extensions");
  const { neededBy } = useProjectNeeds(extension, listed, project);
  if (listed === undefined || listed.maintenance === null || neededBy.length === 0) return null;
  return (
    <Consequence tone="note" title={t("maintenance.neededByTitle", { count: neededBy.length })}>
      {t("maintenance.neededBy", {
        count: neededBy.length,
        names: neededBy.map((other) => other.id).join(", "),
        name: listed.name,
      })}
    </Consequence>
  );
}
