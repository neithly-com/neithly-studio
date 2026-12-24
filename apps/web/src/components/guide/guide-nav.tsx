import { Tabs } from "@base-ui/react/tabs";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ChevronRight,
  Compass,
  FileText,
  FolderTree,
  Hammer,
  House,
  KeyRound,
  type LucideIcon,
  Puzzle,
  Rocket,
  Route,
  Search,
  Server,
  Table2,
  Terminal,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { guideLink, guidePage } from "#src/components/guide/guide";
import {
  GUIDE_PARTS,
  type GuideGroupName,
  type GuidePage,
  type GuidePartName,
  placeOf,
} from "#src/components/guide/guide-pages";
import { Kbd } from "#src/components/ui/kbd";
import { TabList } from "#src/components/ui/page-tabs";
import { KEYMAP, keyLabel } from "#src/lib/ui/keymap";
import { cn } from "#src/lib/utils";

const GROUP_ICON: Record<GuideGroupName, LucideIcon> = {
  start: Rocket,
  build: Hammer,
  run: Activity,
  more: Compass,
  guideStart: Rocket,
  guideWorkflows: Workflow,
  guideData: Route,
  guideProduction: Server,
  guideExtend: Puzzle,
};

/** The reference has no group: each of its pages wears its own icon. */
const PAGE_ICON: Partial<Record<GuidePage, LucideIcon>> = {
  "reference/routes": Route,
  "reference/workflows": Workflow,
  "reference/tables": Table2,
  "reference/variables": KeyRound,
  "reference/commands": Terminal,
  "reference/files": FolderTree,
  "reference/extensions": Puzzle,
};

const ROW =
  "flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground pointer-coarse:py-2.5 [&_svg]:size-4 [&_svg]:shrink-0";

/**
 * The contents of the guide: a tab per part, its search, and the groups of the part, folded but the
 * one of the page shown.
 */
export function GuideNav({
  page,
  onSearch,
  onFollow,
}: {
  page: GuidePage;
  onSearch: () => void;
  /** A page was chosen: the drawer of a phone closes. */
  onFollow?: () => void;
}) {
  const { t, i18n } = useTranslation("shell");
  const place = placeOf(page);
  const current = place.group ?? "start";
  const [shown, setShown] = useState({ page, part: place.part, open: new Set([current]) });
  // Another page: its part is shown and its group unfolded, those unfolded by hand kept.
  if (shown.page !== page) {
    setShown({ page, part: place.part, open: new Set([...shown.open, current]) });
  }
  const toggle = (group: GuideGroupName) => {
    const open = new Set(shown.open);
    if (!open.delete(group)) open.add(group);
    setShown({ ...shown, open });
  };
  const link = (name: GuidePage, className: string, children: React.ReactNode) => (
    <Link
      {...guideLink(name)}
      // The first page is at « /help », which every other page is under: it is not them.
      activeOptions={{ exact: true }}
      onClick={onFollow}
      aria-current={name === page ? "page" : undefined}
      className={className}
    >
      {children}
    </Link>
  );
  /** A page under the hairline of its group: the one read has its bar in the accent colour. */
  const entry = (name: GuidePage) =>
    link(
      name,
      cn(
        "-ml-px block rounded-r-md border-l-2 py-1.5 pr-2 pl-3.5 transition-colors pointer-coarse:py-2.5",
        name === page
          ? "border-primary bg-primary/12 font-medium text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
      ),
      guidePage(name, i18n.language).title,
    );
  const row = (name: GuidePage, label: string, Icon: LucideIcon) =>
    link(
      name,
      cn(
        ROW,
        name === page
          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
          : "text-muted-foreground",
      ),
      <>
        <Icon aria-hidden />
        {label}
      </>,
    );
  return (
    <nav aria-label={t("help.contents")} className="flex flex-col gap-3 text-[0.8125rem]">
      <Tabs.Root
        value={shown.part}
        onValueChange={(part) => setShown({ ...shown, part: part as GuidePartName })}
        className="flex flex-col gap-3"
      >
        <TabList
          label={t("help.parts.label")}
          tabs={GUIDE_PARTS.map((part) => ({
            value: part.name,
            label: t(`help.parts.${part.name}`),
          }))}
          className="-mx-3 justify-between gap-0 px-1 [&_[role=tab]]:px-2 [&_[role=tab]]:text-[0.8125rem]"
        />
        <button
          type="button"
          onClick={onSearch}
          aria-label={t("help.search.label")}
          className="flex items-center gap-2 rounded-lg border border-input px-2.5 py-1.5 text-left text-muted-foreground hover:text-foreground pointer-coarse:py-2.5"
        >
          <Search aria-hidden className="size-4" />
          <span className="flex-1">{t("help.search.button")}</span>
          <Kbd className="pointer-coarse:hidden">{keyLabel(KEYMAP.guideSearch.keys)}</Kbd>
        </button>
        {GUIDE_PARTS.map((part) => (
          <Tabs.Panel key={part.name} value={part.name} className="flex flex-col gap-0.5">
            {part.name === "docs" && row("README", t("help.home"), House)}
            {part.groups.map((group) => {
              if (!group.name) {
                return group.pages.map((name) => (
                  <div key={name}>
                    {row(name, guidePage(name, i18n.language).title, PAGE_ICON[name] ?? FileText)}
                  </div>
                ));
              }
              const open = shown.open.has(group.name);
              const Icon = GROUP_ICON[group.name];
              return (
                <div key={group.name}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggle(group.name)}
                    className={cn(
                      ROW,
                      "w-full text-left font-medium [&_svg]:text-muted-foreground",
                    )}
                  >
                    <Icon aria-hidden />
                    <span className="flex-1">{t(`help.groups.${group.name}`)}</span>
                    <ChevronRight
                      aria-hidden
                      className={cn("transition-transform duration-fast", open && "rotate-90")}
                    />
                  </button>
                  {open && (
                    <ul className="mb-1.5 ml-4 border-l">
                      {group.pages.map((name) => (
                        <li key={name}>{entry(name)}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </nav>
  );
}
