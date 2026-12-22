import { Tabs } from "@base-ui/react/tabs";
import { EXTENSION_TIERS } from "@repo/schemas";
import { useNavigate } from "@tanstack/react-router";
import { PackagePlus, Puzzle } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { useListExtensions, useListMarketplace } from "#src/api/generated/api";
import type { ExtensionItem, Marketplace, Project } from "#src/api/generated/api.schemas";
import { ExtensionCard } from "#src/components/extensions/extension-card";
import { ImportExtensionDialog } from "#src/components/extensions/import-extension-dialog";
import { listingOf } from "#src/components/extensions/listing";
import { MarketplaceView } from "#src/components/extensions/marketplace";
import { FacetMenu } from "#src/components/facet-menu";
import { ListHead, SearchField } from "#src/components/list-head";
import { QueryState, StaleNotice, StateBlock, toolFailed } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { TabList } from "#src/components/ui/page-tabs";
import { sentenceLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { extensionLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** The filters of an extensions page and the tab it shows, in its address. */
export const extensionsSearch = z.object({
  q: z.string().optional().catch(undefined),
  tier: z.array(z.enum(EXTENSION_TIERS)).optional().catch(undefined),
  type: z.literal("app-kind").optional().catch(undefined),
  /** Legacy: the extension a side panel was open on; the address now redirects to its page. */
  extension: z.string().optional().catch(undefined),
  /** The tab: the extensions installed here, or the marketplace. */
  view: z.enum(["installed", "discover"]).optional().catch(undefined),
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
 * who stands behind them and what they bring, then the cards; one opens its own page.
 * Under a project (`project`), those its applications use come first, in a section of their own.
 * A second tab, « Découvrir », is the marketplace (ADR 0051): each installed extension it does not
 * list is marked « non listée », and one whose version it revoked says so.
 */
export function ExtensionsView({
  project,
  filters,
  onFilters,
}: {
  project?: Project;
  filters: ExtensionsSearch;
  /** Changes the address, replacing the entry: the filters are no step back. */
  onFilters: (change: Partial<ExtensionsSearch>) => void;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation(["extensions", "common"]);
  const extensions = useListExtensions();
  // Read once for both tabs; a registry that does not answer leaves the installed ones as they are.
  const marketplace = useListMarketplace({ query: { retry: false } });
  // In the address, so that coming back from the page of an extension lands on the same tab.
  const tab = filters.view ?? "installed";
  const [importing, setImporting] = useState(false);
  const count = extensions.data?.extensions.length;

  return (
    <>
      <StaleNotice query={extensions} why={toolFailed()}>
        {t("stale")}
      </StaleNotice>
      <Tabs.Root
        value={tab}
        onValueChange={(value) =>
          onFilters({ view: value === "discover" ? "discover" : undefined })
        }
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
                  onImport={() => setImporting(true)}
                  onDiscover={() => onFilters({ view: "discover" })}
                />
              )}
            </QueryState>
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="discover" className="outline-none">
          <MarketplaceView project={project} onImport={() => setImporting(true)} />
        </Tabs.Panel>
      </Tabs.Root>
      <ImportExtensionDialog
        open={importing}
        onOpenChange={setImporting}
        onInstalled={(extension) =>
          void navigate(extensionLink(extension.id, { project: project?.slug }))
        }
      />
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
  onImport,
  onDiscover,
}: {
  extensions: ExtensionItem[];
  unread: number;
  marketplace: Marketplace | undefined;
  project: Project | undefined;
  filters: ExtensionsSearch;
  onFilters: (change: Partial<ExtensionsSearch>) => void;
  onImport: () => void;
  onDiscover: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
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
          link={extensionLink(extension.id, { project: project?.slug, view: "installed" })}
          heading={heading}
          listing={listingOf(extension, marketplace)}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ListHead
        search={
          <SearchField
            label={t("search")}
            value={query}
            onChange={(value) => {
              setQuery(value);
              onFilters({ q: value === "" ? undefined : value });
            }}
          />
        }
        aside={
          <WritersOnly>
            <Button onClick={onImport}>
              <PackagePlus aria-hidden /> {t("import")}
            </Button>
          </WritersOnly>
        }
        // Nothing to filter before the first extension.
        filters={
          extensions.length > 0 && (
            <>
              <FacetMenu
                single
                label={t("filters.type")}
                values={filters.type === undefined ? [] : [filters.type]}
                options={[{ value: "app-kind", label: t("filters.appKinds") }]}
                onChange={([type]) => onFilters({ type: type === "app-kind" ? type : undefined })}
              />
              <FacetMenu
                label={t("filters.tier")}
                values={tiers}
                options={EXTENSION_TIERS.map((tier) => ({
                  value: tier,
                  label: t(`filters.${tier}`),
                }))}
                onChange={(values) =>
                  onFilters({
                    tier:
                      values.length > 0
                        ? EXTENSION_TIERS.filter((tier) => values.includes(tier))
                        : undefined,
                  })
                }
              />
            </>
          )
        }
      />
      {unread > 0 && (
        <p role="note" className="text-sm text-muted-foreground">
          {t("unread", { count: unread })}
        </p>
      )}
      {extensions.length === 0 ? (
        <StateBlock
          className="py-10"
          icon={Puzzle}
          heading={<h2 className="text-base font-semibold">{t("none.title")}</h2>}
          actions={
            <>
              <WritersOnly>
                <Button onClick={onImport}>{t("import")}</Button>
              </WritersOnly>
              <Button variant="outline" onClick={onDiscover}>
                {t("tabs.discover")}
              </Button>
            </>
          }
        >
          <p className="text-sm">{t("none.text")}</p>
        </StateBlock>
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
