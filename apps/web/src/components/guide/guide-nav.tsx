import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { guideLink, guidePage } from "#src/components/guide/guide";
import { GUIDE_GROUPS, type GuidePage } from "#src/components/guide/guide-pages";
import { Kbd } from "#src/components/ui/kbd";
import { KEYMAP, keyLabel } from "#src/lib/ui/keymap";
import { cn } from "#src/lib/utils";

/** The contents of the guide: its search, and its pages by group. */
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
  const entry = (name: GuidePage, label: string) => (
    <Link
      {...guideLink(name)}
      // The first page is at « /help », which every other page is under: it is not them.
      activeOptions={{ exact: true }}
      onClick={onFollow}
      aria-current={name === page ? "page" : undefined}
      className={cn(
        "block rounded-md px-2 py-1 transition-colors pointer-coarse:py-2.5",
        name === page
          ? "bg-accent font-medium text-accent-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label={t("help.contents")} className="flex flex-col gap-3 text-[0.8125rem]">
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
      {entry("README", t("help.home"))}
      {GUIDE_GROUPS.map((group) => (
        <div key={group.name}>
          <p className="px-2 pb-1 text-[0.7rem] font-semibold tracking-wider text-muted-foreground uppercase">
            {t(`help.groups.${group.name}`)}
          </p>
          <ul>
            {group.pages.map((name) => (
              <li key={name}>{entry(name, guidePage(name, i18n.language).title)}</li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
