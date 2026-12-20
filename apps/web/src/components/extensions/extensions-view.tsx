import { Tabs } from "@base-ui/react/tabs";
import { EXTENSION_TIERS } from "@repo/schemas";
import type { LinkProps } from "@tanstack/react-router";
import { Filter, PackagePlus, Puzzle, Search } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { useListExtensions, useListMarketplace } from "#src/api/generated/api";
import type { ExtensionItem, Marketplace, Project } from "#src/api/generated/api.schemas";
import { ExtensionCard } from "#src/components/extensions/extension-card";
import { ExtensionPanel } from "#src/components/extensions/extension-panel";
import { ImportExtensionDialog } from "#src/components/extensions/import-extension-dialog";
import { listingOf } from "#src/components/extensions/listing";
import { MarketplaceView } from "#src/components/extensions/marketplace";
import { QueryState, StaleNotice, toolFailed } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { Input } from "#src/components/ui/input";
import { TabList } from "#src/components/ui/page-tabs";
import { sentenceLink } from "#src/components/ui/text-link";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { cn } from "#src/lib/utils";

/** The filters of an extensions page and the extension open beside it, in its address. */
export const extensionsSearch = z.object({
  q: z.string().optional().catch(undefined),
  tier: z.array(z.enum(EXTENSION_TIERS)).optional().catch(undefined),
  type: z.literal("app-kind").optional().catch(undefined),
  extension: z.string().optional().catch(undefined),
  /** The project open in the sidebar: the extensions its applications use come first. */
  project: z.string().optional().catch(undefined),
});
export type ExtensionsSearch = z.infer<typeof extensionsSearch>;

/** Without its accents and its case: « Écrit » is found by « ecrit ». */
function plain(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function matches(extension: ExtensionItem, words: string[]) {
  const haystack = plain(
    [
      extension.name,
      extension.id,
      extension.description ?? "",
      extension.language,
      extension.source.repository,
    ].join(" "),
  );
  return words.every((word) => haystack.includes(word));
}

/**
 * The extensions of the instance (ADR 0032), in cards: a search, the import right of it, chips by
 * who stands behind them and what they bring, then the cards; the detail of one in a side panel.
 * Under a project (`project`), those its applications use come first, in a section of their own.
 * A second tab, « Découvrir », is the marketplace (ADR 0051): each installed extension it does not
 * list is marked « non listée », and one whose version it revoked says so.
 */
export function ExtensionsView({
  project,
  filters,
  onFilters,
  linkTo,
}: {
  project?: Project;
  filters: ExtensionsSearch;
  /** Changes the address, replacing the entry: the filters are no step back. */
  onFilters: (change: Partial<ExtensionsSearch>) => void;
  /** The address of the page with `extension` open. */
  linkTo: (extension: string) => LinkProps;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const extensions = useListExtensions();
  // Read once for both tabs; a registry that does not answer leaves the installed ones as they are.
  const marketplace = useListMarketplace({ query: { retry: false } });
  const [tab, setTab] = useState<"installed" | "discover">("installed");
  const [importing, setImporting] = useState(false);
  const opened = filters.extension;
  const count = extensions.data?.extensions.length;

  return (
    <>
      <StaleNotice query={extensions} why={toolFailed()}>
        {t("stale")}
      </StaleNotice>
      <Tabs.Root
        value={tab}
        onValueChange={(value) => setTab(value as typeof tab)}
        className="flex min-w-0 flex-col gap-4"
      >
        <TabList
          label={t("tabs.label")}
          tabs={[
            { value: "installed", label: t("tabs.installed"), count },
            { value: "discover", label: t("tabs.discover") },
          ]}
        />
        <Tabs.Panel value="installed" className="flex min-w-0 flex-col gap-4 outline-none">
          <div className={cn("min-w-0", extensions.isPending && "min-h-40")}>
            <QueryState query={extensions} loading={t("loading")} error={t("failed")}>
              {(data) => (
                <Installed
                  extensions={data.extensions}
                  unread={data.unread}
                  marketplace={marketplace.data}
                  project={project}
                  filters={filters}
                  onFilters={onFilters}
                  linkTo={linkTo}
                  onImport={() => setImporting(true)}
                />
              )}
            </QueryState>
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="discover" className="outline-none">
          <MarketplaceView
            onImport={() => setImporting(true)}
            onInstalled={(extension) => {
              setTab("installed");
              onFilters({ extension: extension.id });
            }}
          />
        </Tabs.Panel>
      </Tabs.Root>
      <ImportExtensionDialog
        open={importing}
        onOpenChange={setImporting}
        onInstalled={(extension) => {
          setTab("installed");
          onFilters({ extension: extension.id });
        }}
      />
      {opened !== undefined && extensions.data !== undefined && (
        <ExtensionPanel
          extension={extensions.data.extensions.find((each) => each.id === opened)}
          marketplace={marketplace.data}
          project={project}
          onClose={() => onFilters({ extension: undefined })}
        />
      )}
    </>
  );
}

function Installed({
  extensions,
  unread,
  marketplace,
  project,
  filters,
  onFilters,
  linkTo,
  onImport,
}: {
  extensions: ExtensionItem[];
  unread: number;
  marketplace: Marketplace | undefined;
  project: Project | undefined;
  filters: ExtensionsSearch;
  onFilters: (change: Partial<ExtensionsSearch>) => void;
  linkTo: (extension: string) => LinkProps;
  onImport: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const id = useId();
  // What is typed, at once: the address follows it.
  const [query, setQuery] = useState(filters.q ?? "");
  const tiers = filters.tier ?? [];
  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = extensions.filter(
    (extension) =>
      matches(extension, words) &&
      (tiers.length === 0 || tiers.includes(extension.tier)) &&
      (filters.type === undefined || extension.type === filters.type),
  );
  const toggleTier = (tier: ExtensionItem["tier"], pressed: boolean) => {
    const next = pressed ? [...tiers, tier] : tiers.filter((other) => other !== tier);
    onFilters({ tier: next.length > 0 ? next : undefined });
  };
  const filtered = words.length > 0 || tiers.length > 0 || filters.type !== undefined;
  const clear = () => {
    setQuery("");
    onFilters({ q: undefined, tier: undefined, type: undefined });
  };

  // Under a project, those its applications use first.
  const ofProject = project
    ? shown.filter((extension) => extension.uses.some((use) => use.projectId === project.id))
    : [];
  const others = project ? shown.filter((extension) => !ofProject.includes(extension)) : shown;
  const grid = (items: ExtensionItem[], heading: "h2" | "h3") => (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
      {items.map((extension) => (
        <ExtensionCard
          key={extension.id}
          extension={extension}
          link={linkTo(extension.id)}
          current={filters.extension === extension.id}
          heading={heading}
          listing={listingOf(extension, marketplace)}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="relative flex max-w-full min-w-0 flex-[1_1_18rem] items-center">
          <label htmlFor={`${id}-search`} className="sr-only">
            {t("search")}
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
          />
          <Input
            id={`${id}-search`}
            type="search"
            value={query}
            placeholder={t("search")}
            autoComplete="off"
            spellCheck={false}
            className="pl-8"
            onChange={(event) => {
              setQuery(event.target.value);
              onFilters({ q: event.target.value === "" ? undefined : event.target.value });
            }}
          />
        </div>
        <Button className="ml-auto" onClick={onImport}>
          <PackagePlus aria-hidden /> {t("import")}
        </Button>
      </div>
      <div
        role="group"
        aria-label={t("filters.label")}
        className="flex min-w-0 flex-wrap items-center gap-1.5"
      >
        <Filter aria-hidden className="size-3.5 text-muted-foreground" />
        <ToggleChip
          pressed={filters.type === "app-kind"}
          onPressedChange={(pressed) => onFilters({ type: pressed ? "app-kind" : undefined })}
        >
          <Puzzle aria-hidden className="size-3" />
          {t("filters.appKinds")}
        </ToggleChip>
        {EXTENSION_TIERS.map((tier) => (
          <ToggleChip
            key={tier}
            pressed={tiers.includes(tier)}
            onPressedChange={(pressed) => toggleTier(tier, pressed)}
          >
            {t(`filters.${tier}`)}
          </ToggleChip>
        ))}
      </div>
      {unread > 0 && (
        <p role="note" className="text-sm text-muted-foreground">
          {t("unread", { count: unread })}
        </p>
      )}
      {extensions.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground">
          <Trans
            t={t}
            i18nKey="noMatch"
            components={{
              button: <button type="button" className={sentenceLink} onClick={clear} />,
            }}
          />
        </p>
      ) : project ? (
        <>
          <Section title={t("sections.project", { name: project.name })}>
            {ofProject.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {filtered
                  ? t("sections.projectNoMatch", { name: project.name })
                  : t("sections.projectNone", { name: project.name })}
              </p>
            ) : (
              grid(ofProject, "h3")
            )}
          </Section>
          {others.length > 0 && (
            <Section title={t("sections.others")}>{grid(others, "h3")}</Section>
          )}
        </>
      ) : (
        grid(shown, "h2")
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h2 id={id} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}
