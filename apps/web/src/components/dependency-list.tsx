import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "#src/lib/utils";

export interface DependencyRow {
  name: string;
  /** What the name is, in a few words, under it. */
  note?: string;
  /** A word that goes after the name (an extension nobody maintains). */
  mark?: ReactNode;
  /** The range asked. */
  requested: string;
  /** The version the project has, if it has one; `undefined` draws a dash. */
  installed?: string;
  /** One word and what it means; `undefined` leaves the cell empty. */
  state?: { tone: "ok" | "warning" | "muted"; text: string };
  /** The button of the row, if there is one. */
  action?: ReactNode;
  /** Opens the dependency: the name becomes a link. */
  onOpen?: () => void;
}

const TONES = {
  ok: "text-status-success",
  warning: "text-status-waiting",
  muted: "text-muted-foreground",
} as const;

// Fixed columns, so that what is asked, what is there and the state line up from row to row.
const GRID = "@xl:grid-cols-[minmax(0,1fr)_7rem_7rem_8rem_7rem]";

/**
 * Dependencies as a table of fixed columns (name, asked, installed, state, action) under a
 * header row that names them, as the Versions tab is a list and not a bare enumeration. Under
 * `@xl` of its container, each row wraps and every cell names itself.
 */
export function DependencyList({
  rows,
  label,
}: {
  rows: DependencyRow[];
  /** The name of the list for a screen reader. */
  label: string;
}) {
  const { t } = useTranslation("common");
  return (
    <div className="@container">
      <div
        aria-hidden
        className={cn("hidden gap-3 px-3 pb-1 text-xs text-muted-foreground @xl:grid", GRID)}
      >
        <span>{t("dependencyList.name")}</span>
        <span>{t("dependencyList.requested")}</span>
        <span>{t("dependencyList.installed")}</span>
        <span>{t("dependencyList.state")}</span>
        <span />
      </div>
      <ul aria-label={label} className="flex flex-col gap-1">
        {rows.map((row) => (
          <li
            key={row.name}
            className={cn(
              "grid items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm",
              GRID,
            )}
          >
            <div className="flex min-w-0 flex-col">
              {row.onOpen ? (
                <button
                  type="button"
                  onClick={row.onOpen}
                  className="w-fit max-w-full truncate rounded text-left font-medium text-primary underline decoration-primary/30 underline-offset-2 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {row.name}
                </button>
              ) : (
                <span className="truncate font-medium">{row.name}</span>
              )}
              {row.note && (
                <span className="truncate text-xs text-muted-foreground">{row.note}</span>
              )}
              {row.mark}
            </div>
            <Cell term={t("dependencyList.requested")}>
              <span className="font-mono text-xs">{row.requested}</span>
            </Cell>
            <Cell term={t("dependencyList.installed")}>
              <span className="font-mono text-xs">{row.installed ?? "—"}</span>
            </Cell>
            {row.state ? (
              <Cell term={t("dependencyList.state")}>
                <span className={TONES[row.state.tone]}>{row.state.text}</span>
              </Cell>
            ) : (
              <div aria-hidden className="hidden @xl:block" />
            )}
            <div className="flex @xl:justify-end">{row.action}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A cell that says what it is when the row wraps, and only then. */
function Cell({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <span className="w-20 shrink-0 text-xs text-muted-foreground @xl:hidden">{term}</span>
      {children}
    </div>
  );
}
