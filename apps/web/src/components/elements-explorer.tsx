import {
  ChevronDown,
  ChevronRight,
  type LucideIcon,
  SquareFunction,
  Table,
  Workflow,
  Zap,
} from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ElementIndex } from "#src/api/generated/api.schemas";
import { ExtensionTag, extensionOfPath } from "#src/components/extensions/extension-tag";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { CutText } from "#src/components/ui/cut-text";
import { useDrawerWidth } from "#src/components/ui/drawer-edge";
import { Tooltip } from "#src/components/ui/tooltip";
import { setElementsFolded, usePreference } from "#src/lib/preferences";
import { cn } from "#src/lib/utils";

type Element = ElementIndex["elements"][number];

const ORDER = ["workflow", "function", "event", "table"] as const;

/** The same icons as the « new » menu of the explorer, so a kind looks the same everywhere. */
const KIND_ICONS: Record<(typeof ORDER)[number], LucideIcon> = {
  workflow: Workflow,
  function: SquareFunction,
  event: Zap,
  table: Table,
};

const NONE: string[] = [];
const HEIGHT_DEFAULT = 192;
const HEIGHT_MIN = 64;
/** How far an arrow key moves the edge. */
const HEIGHT_STEP = 16;

/** What a row says: the name the code gives, else its identifier, else its file. */
const nameOf = (element: Element) =>
  ("name" in element && element.name) ||
  ("slug" in element && element.slug) ||
  element.path.slice(element.path.lastIndexOf("/") + 1);

type Row = { element: Element; older: Element[] };

/**
 * The rows of one kind. The versions a workflow keeps share a slug and each has its file: they
 * make one row, the latest, with the older ones under it (#1321), where each used to be a row of
 * the same name, none of them numbered.
 */
function rowsOf(ofKind: Element[]): Row[] {
  const rows: Row[] = [];
  const bySlug = new Map<string, Row>();
  for (const element of ofKind) {
    const slug = element.kind === "workflow" ? element.slug : undefined;
    const group = slug === undefined ? undefined : bySlug.get(slug);
    if (group === undefined) {
      const row = { element, older: [] };
      rows.push(row);
      if (slug !== undefined) bySlug.set(slug, row);
    } else if (versionOf(element) > versionOf(group.element)) {
      group.older.push(group.element);
      group.element = element;
    } else {
      group.older.push(element);
    }
  }
  for (const row of rows) row.older.sort((a, b) => versionOf(b) - versionOf(a));
  return rows;
}

const versionOf = (element: Element) => (element.kind === "workflow" ? element.version : 0);

/**
 * A second explorer under the files (#495): the workflows, functions, events and tables of the
 * branch, drafts included, grouped by kind. Each row opens the file that declares it. Its height
 * is the one the viewer gives it by dragging its top edge, kept in this browser (the native
 * `resize` grip was too small to find, and was forgotten at each visit).
 */
export function ElementsExplorer({
  projectId,
  branch,
  selected,
  onOpen,
}: {
  projectId: string;
  branch: string;
  /** The file open. */
  selected: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const index = useIndexWithDrafts(projectId, branch);
  const elements = index.data?.elements;
  const foldedKinds = usePreference((preferences) => preferences.elementsFolded[projectId]) ?? NONE;
  const size = useDrawerWidth("elements-height");
  const height = size.width ?? HEIGHT_DEFAULT;
  const body = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; height: number; moved: boolean }>(undefined);
  const [active, setActive] = useState(false);
  // At most 60% of the screen, as before: the files keep room.
  const clamp = (value: number) =>
    Math.min(Math.max(value, HEIGHT_MIN), Math.round(window.innerHeight * 0.6));
  // Dragging up grows it: its edge is on top.
  const at = (clientY: number) => start.current!.height + (start.current!.y - clientY);
  return (
    <details open className="group/elements relative border-t">
      <Tooltip content={t("common:drawer.resizeHeight")}>
        <span
          role="separator"
          aria-orientation="horizontal"
          aria-label={t("workspace.elementsHeight")}
          aria-valuenow={Math.round(height)}
          aria-valuemin={HEIGHT_MIN}
          tabIndex={0}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            start.current = {
              y: event.clientY,
              height: body.current?.getBoundingClientRect().height ?? height,
              moved: false,
            };
            setActive(true);
          }}
          onPointerMove={(event) => {
            if (!start.current) return;
            start.current.moved = true;
            size.drag(clamp(at(event.clientY)));
          }}
          onPointerUp={(event) => {
            if (!start.current) return;
            if (start.current.moved) size.save(clamp(at(event.clientY)));
            start.current = undefined;
            setActive(false);
          }}
          onPointerCancel={() => {
            start.current = undefined;
            setActive(false);
            size.drag(undefined);
          }}
          onDoubleClick={() => size.save(undefined)}
          onKeyDown={(event) => {
            const by =
              event.key === "ArrowUp"
                ? HEIGHT_STEP
                : event.key === "ArrowDown"
                  ? -HEIGHT_STEP
                  : undefined;
            if (by === undefined) return;
            event.preventDefault();
            size.save(clamp(height + by));
          }}
          className={cn(
            "absolute inset-x-0 top-0 z-30 h-3 -translate-y-1/2 cursor-row-resize touch-none outline-none pointer-coarse:pointer-events-none",
            "after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2 after:bg-primary/60 after:opacity-0 after:transition-opacity after:duration-fast",
            "hover:after:opacity-100 focus-visible:bg-primary/15 focus-visible:after:bg-primary focus-visible:after:opacity-100",
            active && "after:bg-primary after:opacity-100",
          )}
        />
      </Tooltip>
      <summary className="cursor-pointer list-none px-3 py-1.5 text-xs font-medium text-muted-foreground uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {t("elements.title")}
      </summary>
      <div ref={body} style={{ height }} className="max-h-[60vh] min-h-16 overflow-auto px-1 pb-2">
        {elements === undefined ? (
          <p className="px-2 text-xs text-muted-foreground">{t("elements.reading")}</p>
        ) : elements.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">{t("elements.none")}</p>
        ) : (
          ORDER.map((kind) => {
            const ofKind = elements
              .filter((element) => element.kind === kind)
              .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
            const rows = rowsOf(ofKind);
            const Icon = KIND_ICONS[kind];
            // The group of the file open stays open, whatever was folded: folding it would hide
            // where the viewer is.
            const folded =
              foldedKinds.includes(kind) && !ofKind.some((element) => element.path === selected);
            return (
              rows.length > 0 && (
                <section key={kind} aria-label={t(`elements.kinds.${kind}`)}>
                  <h3 className="text-xs font-medium text-muted-foreground">
                    <button
                      type="button"
                      aria-expanded={!folded}
                      onClick={() =>
                        setElementsFolded(
                          projectId,
                          foldedKinds.includes(kind)
                            ? foldedKinds.filter((other) => other !== kind)
                            : [...foldedKinds, kind],
                        )
                      }
                      className="flex w-full items-center gap-1.5 rounded px-2 pt-2 pb-0.5 text-left outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <Icon aria-hidden className="size-3.5 shrink-0" />
                      {t(`elements.kinds.${kind}`)}
                      <span className="font-normal">· {rows.length}</span>
                      {/* At the right edge of the row, as the viewer asked. */}
                      <ChevronDown
                        aria-hidden
                        className={cn(
                          "ml-auto size-3.5 shrink-0 transition-transform duration-fast",
                          folded && "-rotate-90",
                        )}
                      />
                    </button>
                  </h3>
                  <ul hidden={folded}>
                    {rows.map((row) => (
                      <ElementRow
                        key={`${row.element.path}:${row.element.at.from}`}
                        row={row}
                        icon={Icon}
                        selected={selected}
                        onOpen={onOpen}
                      />
                    ))}
                  </ul>
                </section>
              )
            );
          })
        )}
      </div>
    </details>
  );
}

const VERSION_CHIP = "shrink-0 rounded-md border px-1.5 font-mono text-xs text-muted-foreground";

function ElementRow({
  row,
  icon: Icon,
  selected,
  onOpen,
}: {
  row: Row;
  icon: LucideIcon;
  selected: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("editor");
  const { element, older } = row;
  const [open, setOpen] = useState(false);
  // The version being edited stays in view, whatever the toggle says.
  const shown = open || older.some((other) => other.path === selected);
  const tag = extensionOfPath(element.path);
  const versionRow = (item: Element, indented: boolean) => (
    <CutText
      as="button"
      title={item.path}
      type="button"
      aria-current={item.path === selected || undefined}
      onClick={() => onOpen(item.path)}
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent",
        indented ? "ml-5 w-[calc(100%-1.25rem)]" : "min-w-0 flex-1",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{nameOf(item)}</span>
      {item.kind === "workflow" && older.length > 0 && (
        <span
          className={cn(
            VERSION_CHIP,
            item === element && "border-primary/50 bg-primary/10 text-foreground",
          )}
        >
          {item === element
            ? t("elements.versionCurrent", { version: item.version })
            : t("elements.version", { version: item.version })}
        </span>
      )}
      {item === element && tag !== undefined && <ExtensionTag id={tag} />}
    </CutText>
  );
  return (
    <li>
      {older.length === 0 ? (
        <div className="flex">{versionRow(element, false)}</div>
      ) : (
        <div className="flex items-center">
          <button
            type="button"
            aria-expanded={shown}
            aria-label={t(shown ? "elements.hideVersions" : "elements.showVersions", {
              name: nameOf(element),
            })}
            onClick={() => setOpen(!shown)}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
          >
            <ChevronRight
              aria-hidden
              className={cn("size-3.5 transition-transform duration-fast", shown && "rotate-90")}
            />
          </button>
          {versionRow(element, false)}
        </div>
      )}
      {shown && older.length > 0 && (
        <ul>
          {older.map((item) => (
            <li key={`${item.path}:${item.at.from}`}>{versionRow(item, true)}</li>
          ))}
        </ul>
      )}
    </li>
  );
}
