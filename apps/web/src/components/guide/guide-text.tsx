import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  guideLink,
  guideLinksFrom,
  guidePage,
  imageOf,
  neighboursOf,
} from "#src/components/guide/guide";
import { GuideDrawer } from "#src/components/guide/guide-drawer";
import { GuideImage } from "#src/components/guide/guide-image";
import { GuideNav } from "#src/components/guide/guide-nav";
import { type GuidePage, placeOf } from "#src/components/guide/guide-pages";
import { plain } from "#src/components/guide/guide-search";
import { GuideSearchDialog } from "#src/components/guide/guide-search-dialog";
import { GuideToc, type Heading } from "#src/components/guide/guide-toc";
import { blocksOf, Markdown } from "#src/components/markdown";
import { PageTitle } from "#src/components/page-frame";
import { type Crumb, PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { KEYMAP, useShortcut } from "#src/lib/ui/keymap";
import { useWide } from "#src/lib/ui/media";

/**
 * A page of the user guide (#567, R13), as `docs/user` writes it, read as a documentation site:
 * the contents and the search at its left, its sections at its right, the pages before and after
 * under it. Its links to the other pages stay in the console.
 */
export function GuideText({ page, language }: { page: GuidePage; language: string }) {
  const { t } = useTranslation("shell");
  const wide = useWide();
  const [searching, setSearching] = useState(false);
  useShortcut(KEYMAP.guideSearch, (event) => {
    // The key is not typed in the field it opens.
    event.preventDefault();
    setSearching(true);
  });
  const { title, body, ids } = guidePage(page, language);
  let at = 0;
  const headings = blocksOf(body).flatMap((block): Heading[] =>
    block.kind === "heading"
      ? [{ id: ids[at++] ?? "", level: block.level, text: plain(block.text) }]
      : [],
  );
  const { part, group } = placeOf(page);
  const crumbs: Crumb[] = [
    { label: t("help.title"), ...(page === "README" ? {} : { link: guideLink() }) },
    ...(part === "docs" ? [] : [{ label: t(`help.parts.${part}`) }]),
    ...(group ? [{ label: t(`help.groups.${group}`) }] : []),
    ...(page === "README" ? [] : [{ label: title }]),
  ];
  const { previous, next } = neighboursOf(page);
  const neighbour = (name: GuidePage, label: string, end = false) => (
    <Link
      {...guideLink(name)}
      className={`rounded-lg border px-3.5 py-2.5 hover:bg-accent ${end ? "text-right sm:col-start-2" : ""}`}
    >
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="font-medium">
        {name === "README" ? t("help.home") : guidePage(name, language).title}
      </span>
    </Link>
  );
  const openSearch = () => setSearching(true);
  return (
    <>
      <PageTitle parts={page === "README" ? [title] : [title, t("help.title")]} />
      <PageHeader
        crumbs={crumbs}
        {...(wide ? {} : { actions: <GuideDrawer page={page} onSearch={openSearch} /> })}
      />
      <div className="flex items-start">
        {wide && (
          <div className="sticky top-(--header-h) h-[calc(100dvh-var(--header-h))] w-62 shrink-0 overflow-y-auto border-r bg-sidebar p-3 text-sidebar-foreground">
            <GuideNav page={page} onSearch={openSearch} />
          </div>
        )}
        <div className="@container/page min-w-0 flex-1 p-4 md:p-6">
          <article className="mx-auto flex w-full max-w-[45rem] flex-col gap-4">
            <PageHeading>{title}</PageHeading>
            <Markdown
              source={body}
              level={1}
              links={guideLinksFrom(page, language)}
              ids={ids}
              images={(src, alt) => {
                const url = imageOf(page, language, src);
                return url ? <GuideImage src={url} alt={alt} /> : null;
              }}
              guide
            />
            <div className="mt-6 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              {previous && neighbour(previous, t("help.previous"))}
              {next && neighbour(next, t("help.next"), true)}
            </div>
          </article>
        </div>
        <div className="sticky top-(--header-h) hidden max-h-[calc(100dvh-var(--header-h))] w-56 shrink-0 overflow-y-auto py-6 pr-4 xl:block">
          <GuideToc key={`${page}-${language}`} page={page} headings={headings} />
        </div>
      </div>
      <GuideSearchDialog open={searching} onOpenChange={setSearching} />
    </>
  );
}
