import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

/**
 * How wide a page is beside the sidebar: a column centred in it, `wide` for every page of the
 * console (the projects, a project, an environment, its runs, a run), `form` for every other one:
 * the settings, the preferences, the account, a page of text, a page not found, an error. They
 * share one width, and the tabs of a wide page that hold a form take it too (`pageColumn.form`,
 * or `formContent` for a tab already inside the gutter of its page), so that a form is never stuck to the left of the page. A wide screen leaves room on each side
 * of the column, and from one page of the console to the next, nothing moves sideways.
 */
export type PageWidth = "wide" | "form";

/** The classes of each width: the body of a page, and what lines up with it. */
export const pageColumn: Record<PageWidth, string> = {
  wide: "mx-auto w-full max-w-[100rem]",
  /**
   * A guided page: a column of 45rem, its fields one under the other. The root font of the console
   * is 15 px (the default text size), so the column is 675 px, and the cards inside it (`formContent`,
   * 42rem) 630 px; not 720 px, which is 45rem of a 16 px root.
   */
  form: "mx-auto w-full max-w-[45rem]",
};

/** The content of a `form` page, its column without the two 24 px gutters of its body. */
export const formContent = "mx-auto w-full max-w-[42rem]";

/**
 * The body of every page, under its header: the same gutter on every page (16 px on a phone, 24 px
 * from a tablet), so that nothing moves between a page, its loading and its error. Its blocks are
 * stacked, 16 px apart, unless `className` makes it a grid (with `grid-cols-1` at its narrowest:
 * a bare grid grows to its widest item). Its layouts follow its width (`@container/page`), not
 * the screen's: the sidebar takes some of it. It is the column of its page (`width`); its header
 * spans the page above it, whatever the width.
 */
export function PageBody({
  width = "wide",
  className,
  children,
}: {
  width?: PageWidth;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("@container/page flex flex-col gap-4 p-4 md:p-6", pageColumn[width], className)}
    >
      {children}
    </div>
  );
}

/**
 * The title of the tab, the one way a page sets it: its parts, the most precise first, joined by
 * « · » (« Runs · Local »). A part not known yet is left out.
 */
export function PageTitle({ parts }: { parts: (string | null | undefined)[] }) {
  return <title>{parts.filter(Boolean).join(" · ")}</title>;
}
