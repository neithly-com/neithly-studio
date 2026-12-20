import {
  BadgeCheck,
  Blocks,
  Filter,
  PackagePlus,
  Search,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useListMarketplace } from "#src/api/generated/api";
import type { ExtensionItem, Marketplace } from "#src/api/generated/api.schemas";
import type { MarketplaceItem } from "#src/components/extensions/listing";
import { MarketplacePage } from "#src/components/extensions/marketplace-page";
import { QueryState } from "#src/components/load-state";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { Input } from "#src/components/ui/input";
import { textLink } from "#src/components/ui/text-link";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { cn } from "#src/lib/utils";

/** Who stands behind a listed extension: the tool, someone the registry checked, or anyone. */
const SHELVES = ["official", "verified", "community"] as const;
type Shelf = (typeof SHELVES)[number];

function shelvesOf(item: MarketplaceItem): Shelf[] {
  return item.badges.length === 0 ? ["community"] : item.badges;
}

/** Without its accents and its case: « Écrit » is found by « ecrit ». */
function plain(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * « Découvrir »: the extensions of the registry (ADR 0051) in cards, found by a search and by who
 * stands behind them; one opens its page, which installs it. The import from a repository stays,
 * for an extension the registry does not list.
 */
export function MarketplaceView({
  onImport,
  onInstalled,
}: {
  onImport: () => void;
  onInstalled: (extension: ExtensionItem) => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const marketplace = useListMarketplace({ query: { retry: false } });
  const [opened, setOpened] = useState<string>();
  const item = marketplace.data?.extensions.find((each) => each.key === opened);
  return (
    <div className={cn("flex min-w-0 flex-col gap-4", marketplace.isPending && "min-h-40")}>
      <QueryState
        query={marketplace}
        loading={t("market.loading")}
        error={
          <div className="flex flex-col items-start gap-2">
            <p>{t("market.failed")}</p>
            <Button variant="outline" onClick={onImport}>
              <PackagePlus aria-hidden /> {t("market.importUnlisted")}
            </Button>
          </div>
        }
      >
        {(data) => <Shelves data={data} onOpen={setOpened} onImport={onImport} opened={opened} />}
      </QueryState>
      {item && (
        <MarketplacePage
          item={item}
          onClose={() => setOpened(undefined)}
          onInstalled={(extension) => {
            setOpened(undefined);
            onInstalled(extension);
          }}
        />
      )}
    </div>
  );
}

function Shelves({
  data,
  opened,
  onOpen,
  onImport,
}: {
  data: Marketplace;
  opened: string | undefined;
  onOpen: (key: string) => void;
  onImport: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const id = useId();
  const [query, setQuery] = useState("");
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = data.extensions.filter((item) => {
    const haystack = plain(
      [item.name, item.id, item.description ?? "", item.author ?? "", ...item.categories].join(" "),
    );
    return (
      words.every((word) => haystack.includes(word)) &&
      (shelves.length === 0 || shelvesOf(item).some((shelf) => shelves.includes(shelf)))
    );
  });
  return (
    <>
      {data.stale && (
        <p role="status" className="flex items-start gap-2 text-sm text-status-waiting">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {t("market.stale")} <Time value={data.fetchedAt} />
          </span>
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="relative flex max-w-full min-w-0 flex-[1_1_18rem] items-center">
          <label htmlFor={`${id}-search`} className="sr-only">
            {t("market.search")}
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
          />
          <Input
            id={`${id}-search`}
            type="search"
            value={query}
            placeholder={t("market.search")}
            autoComplete="off"
            spellCheck={false}
            className="pl-8"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button variant="outline" className="ml-auto" onClick={onImport}>
          <PackagePlus aria-hidden /> {t("market.importUnlisted")}
        </Button>
      </div>
      <div
        role="group"
        aria-label={t("filters.label")}
        className="flex min-w-0 flex-wrap items-center gap-1.5"
      >
        <Filter aria-hidden className="size-3.5 text-muted-foreground" />
        {SHELVES.map((shelf) => (
          <ToggleChip
            key={shelf}
            pressed={shelves.includes(shelf)}
            onPressedChange={(pressed) =>
              setShelves(pressed ? [...shelves, shelf] : shelves.filter((other) => other !== shelf))
            }
          >
            {t(`market.shelves.${shelf}`)}
          </ToggleChip>
        ))}
      </div>
      {data.extensions.length === 0 ? (
        <p className="text-muted-foreground">{t("market.none")}</p>
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground">{t("market.noMatch")}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
          {shown.map((item) => (
            <MarketplaceCard
              key={item.key}
              item={item}
              current={opened === item.key}
              onOpen={() => onOpen(item.key)}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** The icon an extension gives, else blocks on a tile. */
export function ListedMark({ item, className }: { item: MarketplaceItem; className?: string }) {
  return item.icon === null ? (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground [&_svg]:size-5",
        className,
      )}
    >
      <Blocks />
    </span>
  ) : (
    <img
      src={item.icon}
      alt=""
      loading="lazy"
      className={cn("size-10 shrink-0 rounded-[10px] object-cover", className)}
    />
  );
}

/** Its badges: official (the tool's own) and verified (checked by the registry). */
export function ListedBadges({ item }: { item: MarketplaceItem }) {
  const { t } = useTranslation("extensions");
  return (
    <span className="flex shrink-0 flex-wrap gap-1">
      {item.badges.map((badge) => {
        const Icon = badge === "official" ? BadgeCheck : ShieldCheck;
        return (
          <span
            key={badge}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 text-xs leading-5 font-medium [&_svg]:size-3.5",
              badge === "official"
                ? "bg-primary/10 text-primary"
                : "bg-status-success/10 text-status-success",
            )}
          >
            <Icon aria-hidden />
            {t(`market.shelves.${badge}`)}
          </span>
        );
      })}
    </span>
  );
}

function MarketplaceCard({
  item,
  current,
  onOpen,
}: {
  item: MarketplaceItem;
  current: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation("extensions");
  const update =
    item.installed !== null && item.offered !== null && item.offered !== item.installed;
  return (
    <li
      className={cn(
        "relative flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-foreground/30",
        current && "border-primary/60 ring-2 ring-primary/30",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <ListedMark item={item} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="min-w-0 text-base font-semibold">
            {/* The whole card opens its page; its name is what a screen reader hears. */}
            <button
              type="button"
              onClick={onOpen}
              className={cn(
                textLink,
                "text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring",
              )}
            >
              {item.name}
            </button>
          </h3>
          <span className="truncate text-xs text-muted-foreground">
            {t("market.by", { author: item.author ?? item.id.split("/")[0] })}
          </span>
        </div>
        <ListedBadges item={item} />
      </div>
      {item.description !== null && (
        <p className="line-clamp-2 text-sm text-muted-foreground" title={item.description}>
          {item.description}
        </p>
      )}
      <div className="mt-auto flex min-w-0 items-center gap-3 border-t pt-2.5 text-xs text-muted-foreground">
        <span className="flex-1 truncate">
          {item.installed === null
            ? item.categories.map((category) => `#${category}`).join(" ")
            : update
              ? t("market.updatable", { version: item.offered })
              : t("market.installed")}
        </span>
        <span className="font-mono text-foreground">{item.latest}</span>
      </div>
    </li>
  );
}
