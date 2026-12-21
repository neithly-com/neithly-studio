import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpCircle,
  BookOpen,
  Check,
  Download,
  History,
  Images,
  KeyRound,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListMarketplaceQueryKey,
  installExtension,
  useReadMarketplaceDocs,
} from "#src/api/generated/api";
import type { ExtensionItem } from "#src/api/generated/api.schemas";
import { useExtensionsChanged } from "#src/components/extensions/extension-panel";
import { extensionRefusal } from "#src/components/extensions/extension-refusal";
import type { MarketplaceItem } from "#src/components/extensions/listing";
import { ListedBadges, ListedMark } from "#src/components/extensions/marketplace";
import { FormError } from "#src/components/form";
import { Markdown } from "#src/components/markdown";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { DrawerEdge, useDrawerWidth } from "#src/components/ui/drawer-edge";
import { IconButton } from "#src/components/ui/icon-button";
import { textLink } from "#src/components/ui/text-link";
import { cn } from "#src/lib/utils";

/** The kinds of permission a manifest declares, in the order the page lists them. */
const PERMISSIONS = ["tables", "routes", "env", "network"] as const;

/**
 * The page of an extension of the marketplace, in a side panel: its banner, who stands behind it,
 * the version this tool installs (or updates to), what it asks for, its versions (verified,
 * revoked), its screenshots, its README in the language of the console when it has one, and its
 * changelog.
 */
export function MarketplacePage({
  item,
  onClose,
  onInstalled,
}: {
  item: MarketplaceItem;
  onClose: () => void;
  onInstalled: (extension: ExtensionItem) => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const heading = useRef<HTMLHeadingElement>(null);
  const size = useDrawerWidth("extension");

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [item.key]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <section
      aria-labelledby="marketplace-page"
      className="fixed top-(--header-h) right-0 bottom-0 z-20 flex w-[min(var(--pane-w,30rem),calc(100vw-2rem))] flex-col border-l bg-card pr-(--safe-right) pb-(--safe-bottom) shadow-[-16px_0_40px_-8px_var(--pane-shadow)] [--pane-shadow:var(--edge-shadow)] dark:[--pane-shadow:oklch(0_0_0/0.85)]"
      style={size.width === undefined ? undefined : { width: size.width }}
    >
      <DrawerEdge label={t("panel.width")} size={size} />
      <div className="flex items-start gap-3 border-b p-3">
        <ListedMark item={item} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2
            ref={heading}
            id="marketplace-page"
            tabIndex={-1}
            className="truncate text-base font-semibold outline-none"
            title={item.name}
          >
            {item.name}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">{item.id}</span>
            <ListedBadges item={item} />
          </div>
        </div>
        <IconButton size="icon-sm" label={t("common:actions.close")} onClick={onClose}>
          <X aria-hidden />
        </IconButton>
      </div>
      <PageBody key={item.key} item={item} onInstalled={onInstalled} />
    </section>
  );
}

function PageBody({
  item,
  onInstalled,
}: {
  item: MarketplaceItem;
  onInstalled: (extension: ExtensionItem) => void;
}) {
  const { t, i18n } = useTranslation(["extensions", "common"]);
  const offered = item.versions.find((version) => version.version === item.offered);
  const shown = offered ?? item.versions.find((version) => version.version === item.latest);
  const docs = useReadMarketplaceDocs(
    item.key,
    { version: shown?.version ?? item.latest, language: i18n.language.slice(0, 2) },
    { query: { enabled: shown !== undefined, retry: false } },
  );
  const asks = PERMISSIONS.flatMap((kind) =>
    (shown?.permissions[kind] ?? []).map((value) => ({ kind, value })),
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3" data-scroll="">
      {shown?.docs.banner && (
        <img
          src={shown.docs.banner}
          alt=""
          className="aspect-[4/1] w-full rounded-lg border object-cover"
        />
      )}
      {item.description !== null && <p className="text-sm">{item.description}</p>}

      <Install item={item} onInstalled={onInstalled} />

      <Part title={t("market.page.asks")} icon={KeyRound}>
        {asks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("market.page.asksNothing")}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {asks.map(({ kind, value }) => (
              <li key={`${kind}:${value}`} className="flex items-baseline gap-2">
                <span className="w-24 shrink-0 text-xs text-muted-foreground">
                  {t(`market.page.permissions.${kind}`)}
                </span>
                <code className="min-w-0 font-mono text-xs break-all">{value}</code>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part title={t("market.page.versions")} icon={History}>
        <ul className="flex flex-col gap-1 text-sm">
          {item.versions.map((version) => (
            <li key={version.version} className="flex flex-wrap items-center gap-2">
              <span className={cn("font-mono", version.revoked && "line-through")}>
                {version.version}
              </span>
              {version.published !== null && (
                <Time value={version.published} className="text-xs text-muted-foreground" />
              )}
              {version.verified && (
                <span className="text-status-success inline-flex items-center gap-1 text-xs">
                  <ShieldCheck aria-hidden className="size-3.5" />
                  {t("market.shelves.verified")}
                </span>
              )}
              {version.revoked && (
                <span className="inline-flex items-center gap-1 text-xs text-destructive">
                  <TriangleAlert aria-hidden className="size-3.5" />
                  {t("market.page.revoked")}
                </span>
              )}
              {version.version === item.installed && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Check aria-hidden className="size-3.5" />
                  {t("market.installed")}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Part>

      {shown !== undefined && shown.docs.screenshots.length > 0 && (
        <Part title={t("market.page.screenshots")} icon={Images}>
          <ul className="flex snap-x gap-2 overflow-x-auto pb-1">
            {shown.docs.screenshots.map((url, index) => (
              <li key={url} className="shrink-0 snap-start">
                <img
                  src={url}
                  alt={t("market.page.screenshot", { number: index + 1 })}
                  loading="lazy"
                  className="h-40 rounded-md border object-cover"
                />
              </li>
            ))}
          </ul>
        </Part>
      )}

      <Part title={t("market.page.readme")} icon={BookOpen}>
        {docs.data === undefined ? (
          <p className="text-sm text-muted-foreground">
            {docs.isError ? t("market.page.readmeFailed") : t("market.page.readmeLoading")}
          </p>
        ) : docs.data.readme === null ? (
          <p className="text-sm text-muted-foreground">{t("market.page.noReadme")}</p>
        ) : (
          <div lang={docs.data.language ?? undefined}>
            <Markdown source={docs.data.readme} level={4} />
          </div>
        )}
        {docs.data?.changelog != null && (
          <details className="text-sm">
            <summary className={cn(textLink, "cursor-pointer")}>
              {t("market.page.changelog")}
            </summary>
            <div className="pt-2">
              <Markdown source={docs.data.changelog} level={4} />
            </div>
          </details>
        )}
      </Part>

      <p className="text-xs text-muted-foreground">
        {t("market.page.source", { repository: item.repository, path: item.path || "/" })}
        {item.license !== null && ` · ${item.license}`}
      </p>
    </div>
  );
}

/**
 * Installs the version this tool accepts, or updates to it: from the tag of its release, as an
 * import from the repository would, without typing it.
 */
function Install({
  item,
  onInstalled,
}: {
  item: MarketplaceItem;
  onInstalled: (extension: ExtensionItem) => void;
}) {
  const { t } = useTranslation("extensions");
  const changed = useExtensionsChanged();
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string>();
  const errorId = useId();
  const offered = item.versions.find((version) => version.version === item.offered);
  const installed = item.installed !== null;
  const current = installed && item.installed === item.offered;

  const install = async () => {
    if (!offered) return;
    setSending(true);
    setRefused(undefined);
    try {
      const extension = await installExtension({
        repository: item.repository,
        folder: item.path,
        ref: offered.tag,
      });
      await Promise.all([
        changed(),
        queryClient.invalidateQueries({ queryKey: getListMarketplaceQueryKey() }),
      ]);
      onInstalled(extension);
    } catch (error) {
      setRefused(extensionRefusal(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      {offered === undefined ? (
        <p className="text-sm text-muted-foreground">{t("market.page.noneOffered")}</p>
      ) : current ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <Check aria-hidden className="text-status-success size-4" />
          {t("market.page.upToDate", { version: item.installed })}
        </p>
      ) : (
        <Button
          onClick={install}
          disabled={sending}
          aria-describedby={refused === undefined ? undefined : errorId}
        >
          {installed ? <ArrowUpCircle aria-hidden /> : <Download aria-hidden />}
          {sending
            ? t("importDialog.installing")
            : installed
              ? t("market.page.update", { version: offered.version })
              : t("market.page.install", { version: offered.version })}
        </Button>
      )}
      {item.offered !== null && item.offered !== item.latest && (
        <p className="text-xs text-muted-foreground">
          {t("market.page.newerNeedsTool", { latest: item.latest, offered: item.offered })}
        </p>
      )}
      <div id={errorId}>
        <FormError message={refused} />
      </div>
    </div>
  );
}

function Part({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof BookOpen;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3
        id={id}
        className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        <Icon aria-hidden className="size-3.5" />
        {title}
      </h3>
      {children}
    </section>
  );
}
