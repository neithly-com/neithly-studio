import { Autocomplete } from "@base-ui/react/autocomplete";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { guideLink } from "#src/components/guide/guide";
import { placeOf } from "#src/components/guide/guide-pages";
import { marked, searchByPage, type Section, snippetOf } from "#src/components/guide/guide-search";
import { DialogShell } from "#src/components/ui/dialog";
import { menuItem } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

function Marked({ text, query }: { text: string; query: string }) {
  return marked(text, query).map((part, at) =>
    at % 2 === 1 ? (
      <mark key={at} className="rounded-sm bg-primary/30 text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** The search of the guide: what is typed, and the sections that hold it. */
export function GuideSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("shell");
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      label={t("help.search.label")}
      placement="top"
      className="flex max-h-[min(36rem,80dvh)] max-w-xl flex-col overflow-hidden"
    >
      <Results close={() => onOpenChange(false)} />
    </DialogShell>
  );
}

/** Mounted with the dialog, so that it opens on an empty field. */
function Results({ close }: { close: () => void }) {
  const { t, i18n } = useTranslation("shell");
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const { total, pages, groups } = searchByPage(query, i18n.language);
  return (
    <Autocomplete.Root
      open
      inline
      items={groups}
      filter={null}
      autoHighlight="always"
      keepHighlight
      value={query}
      onValueChange={(value, details) => {
        // A result chosen leaves the field as typed: it leads to a page, it completes nothing.
        if (details.reason !== "item-press") setQuery(value);
      }}
      itemToStringValue={(section: Section) => section.title}
    >
      <div className="flex shrink-0 items-center gap-2 border-b px-3">
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <Autocomplete.Input
          aria-label={t("help.search.label")}
          placeholder={t("help.search.placeholder")}
          className="h-11 w-full min-w-0 bg-transparent text-sm outline-none"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
        {query.trim() !== "" && total === 0 && (
          <p role="status" className="px-4 py-6 text-sm text-muted-foreground">
            {t("help.search.none")}
          </p>
        )}
        {total > 0 && (
          <p role="status" className="px-4 py-1 text-xs text-muted-foreground">
            {t("help.search.found", {
              count: total,
              pages,
              ...(pages === 1 ? { context: "one" } : {}),
            })}
          </p>
        )}
        <Autocomplete.List>
          {(group: (typeof groups)[number]) => (
            <Autocomplete.Group key={group.page} items={group.items}>
              <Autocomplete.GroupLabel className="flex items-center gap-2 px-4 pt-2 pb-1 text-sm font-semibold">
                <span className="rounded border px-1.5 text-[0.65rem] font-normal text-muted-foreground">
                  {t(`help.parts.${placeOf(group.page).part}`)}
                </span>
                <span className="truncate">
                  <Marked text={group.title} query={query} />
                </span>
              </Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(section: Section) => (
                  <Autocomplete.Item
                    key={`${section.page}#${section.anchor ?? ""}`}
                    value={section}
                    onClick={() => {
                      close();
                      void navigate(guideLink(section.page, section.anchor));
                    }}
                    className={cn(menuItem, "mx-1 block px-3 py-1.5 text-sm")}
                  >
                    <span className="block truncate text-xs text-muted-foreground">
                      {section.anchor ? (
                        <Marked text={section.title} query={query} />
                      ) : (
                        t("help.search.top")
                      )}
                    </span>
                    <span className="line-clamp-2 text-[0.8125rem]">
                      <Marked text={snippetOf(section.text, query)} query={query} />
                    </span>
                  </Autocomplete.Item>
                )}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
      </div>
    </Autocomplete.Root>
  );
}
