import { Popover } from "@base-ui/react/popover";
import { Bookmark, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import type { DataFilter, DataSearch } from "#src/components/database/data-view";
import { Button } from "#src/components/ui/button";
import { IconButton, RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";

// A view is a sort and filters of a table kept under a name (CO-7). Kept in this browser, as the
// layout of the columns is: a view is a way to read, not a thing of the project.

/** The views a table keeps at most: the list stays a list one reads. */
const MAX_VIEWS = 20;

export interface SavedView {
  name: string;
  sort?: string | undefined;
  order?: "asc" | "desc" | undefined;
  filters?: DataFilter[] | undefined;
}

const viewsSchema = z.array(
  z.object({
    name: z.string().min(1).max(60),
    sort: z.string().optional(),
    order: z.enum(["asc", "desc"]).optional(),
    filters: z
      .array(
        z.object({
          column: z.string(),
          op: z.string(),
          value: z.string().optional(),
        }),
      )
      .optional(),
  }),
);

const keyOf = (project: string, table: string) => `nocode:views:${project}:${table}`;

/** The views kept for a table; none when what is kept is unreadable or the storage is closed. */
function readViews(key: string): SavedView[] {
  try {
    const parsed = viewsSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "[]"));
    return parsed.success ? (parsed.data as SavedView[]) : [];
  } catch {
    return [];
  }
}

function writeViews(key: string, views: SavedView[]) {
  try {
    localStorage.setItem(key, JSON.stringify(views));
  } catch {
    // Private mode, or the storage is full: the views of this visit stay in the page.
  }
}

/** « Vues » of a table: its saved views, applied with a click, and the one being read, saved. */
export function SavedViews({
  project,
  table,
  current,
  onApply,
}: {
  project: string;
  table: string;
  /** What the table is read by now. */
  current: DataSearch;
  onApply: (view: SavedView) => void;
}) {
  const { t } = useTranslation("database");
  const key = keyOf(project, table);
  const [views, setViews] = useState(() => readViews(key));
  const [name, setName] = useState("");
  const keep = (next: SavedView[]) => {
    setViews(next);
    writeViews(key, next);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const named = name.trim();
    if (named === "") return;
    const view: SavedView = {
      name: named,
      ...(current.sort !== undefined && { sort: current.sort, order: current.order ?? "asc" }),
      ...(current.filters && current.filters.length > 0 && { filters: current.filters }),
    };
    // The same name again is the same view, read anew.
    keep([...views.filter((item) => item.name !== named), view].slice(-MAX_VIEWS));
    setName("");
  };
  return (
    <PopoverRoot>
      <Popover.Trigger
        render={
          <Button variant="outline" size="sm">
            <Bookmark aria-hidden />
            {t("views.open")}
            {views.length > 0 && (
              <span className="rounded bg-primary/12 px-1.5 font-mono text-xs text-primary">
                {views.length}
              </span>
            )}
          </Button>
        }
      />
      <PopoverPopup className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3">
        {/* Where it is is known: the title is for a screen reader only. */}
        <Popover.Title className="sr-only">{t("views.title", { table })}</Popover.Title>
        {views.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("views.none")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {views.map((view) => (
              <li key={view.name} className="flex items-center gap-2 text-sm">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-w-0 flex-1 justify-start"
                  onClick={() => onApply(view)}
                >
                  <span className="truncate">{view.name}</span>
                </Button>
                <RemoveButton
                  size="icon-sm"
                  label={t("views.remove", { name: view.name })}
                  onClick={() => keep(views.filter((item) => item.name !== view.name))}
                />
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={save} className="flex gap-2 border-t pt-3">
          <Input
            aria-label={t("views.name")}
            placeholder={t("views.name")}
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-7 min-w-0 flex-1 text-sm"
          />
          <IconButton
            type="submit"
            variant="outline"
            size="icon-sm"
            label={t("views.save")}
            disabled={name.trim() === ""}
          >
            <Plus aria-hidden />
          </IconButton>
        </form>
      </PopoverPopup>
    </PopoverRoot>
  );
}
