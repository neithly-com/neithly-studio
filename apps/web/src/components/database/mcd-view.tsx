import { Link } from "@tanstack/react-router";
import { CodeXml, Minus, Plus, RotateCcw } from "lucide-react";
import { type PointerEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import { shortType } from "#src/components/database/column-kinds";
import { NoTableState } from "#src/components/database/no-table-state";
import { ExtensionTag } from "#src/components/extensions/extension-tag";
import { buttonVariants } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { IconButton } from "#src/components/ui/icon-button";
import { Tooltip } from "#src/components/ui/tooltip";
import { TypeIcon } from "#src/components/ui/type-badge";
import { i18n } from "#src/i18n/i18n";
import {
  BOX_WIDTH,
  type Diagram,
  diagramOf,
  HEADER_HEIGHT,
  type PlacedTable,
  type Relation,
  ROW_HEIGHT,
} from "#src/lib/data/mcd-layout";
import { projectEditorLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** Around the diagram, inside its frame: room for the loops of a table that points at itself. */
const MARGIN = 32;
/** How far a loop of a table on itself goes out of its box. */
const LOOP = 24;

/** How far the diagram zooms out and in, and by how much a click goes. */
const ZOOM_MIN = 0.4;
const ZOOM_MAX = 2;
const ZOOM_STEP = 0.2;

/** What the pointer is over: a table, or one of its columns. */
interface Hovered {
  table: string;
  column?: string | undefined;
}

/** Whether a relation touches what is hovered: its table, or its column as a key of the relation. */
function touches(relation: Relation, hovered: Hovered | undefined) {
  if (!hovered) return false;
  const { table, column } = hovered;
  if (column === undefined) return relation.from === table || relation.to === table;
  return (
    (relation.from === table && relation.columns.includes(column)) ||
    (relation.to === table && relation.foreignColumns.includes(column))
  );
}

/** The middle of the row of `column` in a placed table, from the top of the diagram. */
function rowY(placed: PlacedTable, column: string) {
  const index = placed.table.columns.findIndex((item) => item.name === column);
  return placed.y + HEADER_HEIGHT + Math.max(0, index) * ROW_HEIGHT + ROW_HEIGHT / 2;
}

/**
 * The line of a relation: from the row of the key that points (the many side) to the row of the
 * key it points at, from the side of a box that faces the other; a table on itself, a loop on its
 * right.
 */
function pathOf(relation: Relation, byName: ReadonlyMap<string, PlacedTable>) {
  const from = byName.get(relation.from)!;
  const to = byName.get(relation.to)!;
  const y1 = rowY(from, relation.columns[0]!);
  const y2 = rowY(to, relation.foreignColumns[0]!);
  if (from === to || from.x === to.x) {
    // The right side of both: a loop out and back.
    const x = from.x + BOX_WIDTH;
    return {
      d: `M ${x} ${y1} C ${x + LOOP * 2} ${y1}, ${x + LOOP * 2} ${y2}, ${x} ${y2}`,
      start: { x: x + 6, y: y1 - 6 },
      end: { x: x + 6, y: y2 - 6 },
    };
  }
  const rightward = from.x < to.x;
  const x1 = rightward ? from.x + BOX_WIDTH : from.x;
  const x2 = rightward ? to.x : to.x + BOX_WIDTH;
  const middle = (x1 + x2) / 2;
  return {
    d: `M ${x1} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${x2} ${y2}`,
    start: { x: x1 + (rightward ? 6 : -14), y: y1 - 6 },
    end: { x: x2 + (rightward ? -14 : 6), y: y2 - 6 },
  };
}

/** A relation said in words, as the list under the diagram and the title of its line say it. */
export function relationSaid(relation: Relation) {
  const pairs = relation.columns
    .map(
      (column, index) =>
        `${relation.from}.${column} → ${relation.to}.${relation.foreignColumns[index]}`,
    )
    .join(", ");
  const many = i18n.t(`database:schema.${relation.one ? "oneToOne" : "oneToMany"}`);
  return `${pairs} · ${many}`;
}

/** A table in its box: its name and how many columns, then each column, its keys marked. */
function TableBox({
  placed,
  hovered,
  onHover,
  linked,
  extension,
}: {
  placed: PlacedTable;
  hovered: Hovered | undefined;
  onHover: (hovered: Hovered | undefined) => void;
  /** Whether a relation of what is hovered ends in this table. */
  linked: boolean;
  /** The extension that brought the table, when one did. */
  extension: string | undefined;
}) {
  const { t } = useTranslation("database");
  const { table } = placed;
  const foreign = new Set(table.foreignKeys.flatMap((key) => key.columns));
  const id = `mcd-${table.name}`;
  return (
    <section
      aria-labelledby={id}
      onPointerEnter={() => onHover({ table: placed.table.name })}
      onPointerLeave={() => onHover(undefined)}
      className={cn(
        "absolute flex flex-col overflow-hidden rounded-lg border bg-card shadow-xs transition-colors duration-base",
        (linked || hovered?.table === placed.table.name) && "border-primary",
      )}
      style={{
        left: placed.x + MARGIN,
        top: placed.y + MARGIN,
        width: BOX_WIDTH,
        height: placed.height,
      }}
    >
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted/60 px-3"
        style={{ height: HEADER_HEIGHT }}
      >
        {/* The name alone names the box: its count of columns follows it. */}
        <CutText
          as="h3"
          id={id}
          className="truncate font-mono text-sm font-semibold"
          title={table.name}
        >
          {table.name}
        </CutText>
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {extension !== undefined && <ExtensionTag id={extension} />}
          {t("schema.columns", { count: table.columns.length })}
        </span>
      </div>
      <ul>
        {table.columns.map((column) => {
          const keys = [
            table.primaryKey.includes(column.name) && "PK",
            foreign.has(column.name) && "FK",
          ].filter((key): key is string => key !== false);
          const short = shortType(column.type);
          return (
            <CutText
              as="li"
              key={column.name}
              onPointerEnter={() => onHover({ table: table.name, column: column.name })}
              className={cn(
                "flex items-center gap-2 px-3 text-xs",
                hovered?.table === table.name && hovered.column === column.name && "bg-primary/10",
              )}
              style={{ height: ROW_HEIGHT }}
              // Both in full, and the short type as the row writes it, which a narrow box cuts;
              // then what a field of a form would need to know: null, a default.
              title={[
                `${column.name} ${column.type}${short === column.type ? "" : ` (${short})`}`,
                column.notNull ? t("schema.required") : t("schema.optional"),
                column.hasDefault ? t("schema.hasDefault") : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <span className="flex w-9 shrink-0 gap-0.5">
                {keys.map((key) => (
                  <Tooltip key={key} content={key === "PK" ? t("primaryKey") : t("foreignKey")}>
                    <abbr
                      className={cn(
                        "rounded px-1 font-mono text-[0.625rem] font-semibold no-underline",
                        key === "PK" ? "bg-primary/12 text-primary" : "bg-muted text-foreground",
                      )}
                    >
                      {key}
                    </abbr>
                  </Tooltip>
                ))}
              </span>
              {/* The name has the room first: the type, written short, gives up its own before
                  the name gives any (`created_at` was cut to « c » by its type). The row's title
                  says both in full. */}
              <span className="min-w-0 truncate font-mono">{column.name}</span>
              <span className="ml-auto flex min-w-[4ch] shrink-[100] items-center gap-1 font-mono text-muted-foreground">
                <TypeIcon type={column.type} className="size-3" />
                <span className="truncate">{short}</span>
              </span>
            </CutText>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The tables of the code and their relations, drawn: a table pointed at stands left of those that
 * point at it. The lines are drawn only: each relation is also said in a list under the diagram,
 * which a screen reader reads. The schema is changed in the editor, on its tables, where the
 * migration is made at the commit (ADR 0020): a link leads there, on the branch of the environment.
 */
export function McdView({
  tables,
  extensionTables,
  project,
  environment,
  branch,
}: {
  tables: readonly AdminTablesTablesItem[];
  /** The extension that brought each table it did, by table name. */
  extensionTables: ReadonlyMap<string, string>;
  /** The slug of the project, whose editor the link opens. */
  project: string;
  /** The name of the environment, as the empty state says it. */
  environment: string;
  /** The branch of the environment; its default branch when it follows none. */
  branch: string | undefined;
}) {
  const { t } = useTranslation("database");
  const diagram: Diagram = diagramOf(tables);
  const byName = new Map(diagram.tables.map((placed) => [placed.table.name, placed]));
  const width = diagram.width + MARGIN * 2 + LOOP * 2;
  const height = diagram.height + MARGIN * 2;
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<Hovered>();
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number }>(null);
  if (tables.length === 0) {
    return <NoTableState environment={environment} project={project} />;
  }
  const zoomTo = (next: number) =>
    setZoom(Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)) * 100) / 100);
  // The tables a relation of what is hovered leads to.
  const linked = new Set(
    diagram.relations
      .filter((relation) => touches(relation, hovered))
      .flatMap((relation) => [relation.from, relation.to]),
  );
  // Dragged on the background with a mouse: the diagram follows, as on a canvas. A finger scrolls.
  const grab = (event: PointerEvent<HTMLDivElement>) => {
    const box = scroller.current;
    if (!box || event.pointerType !== "mouse" || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("section")) return;
    drag.current = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
    box.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = scroller.current;
    const from = drag.current;
    if (!box || !from) return;
    box.scrollLeft = from.left - (event.clientX - from.x);
    box.scrollTop = from.top - (event.clientY - from.y);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1 text-sm">
        <IconButton
          size="icon-sm"
          label={t("schema.zoomOut")}
          disabled={zoom <= ZOOM_MIN}
          onClick={() => zoomTo(zoom - ZOOM_STEP)}
        >
          <Minus aria-hidden />
        </IconButton>
        <span className="w-12 text-center font-mono text-xs">{Math.round(zoom * 100)} %</span>
        <IconButton
          size="icon-sm"
          label={t("schema.zoomIn")}
          disabled={zoom >= ZOOM_MAX}
          onClick={() => zoomTo(zoom + ZOOM_STEP)}
        >
          <Plus aria-hidden />
        </IconButton>
        <IconButton
          size="icon-sm"
          label={t("schema.zoomReset")}
          disabled={zoom === 1}
          onClick={() => zoomTo(1)}
        >
          <RotateCcw aria-hidden />
        </IconButton>
      </div>
      {/* A scroller of its own, reached by the keyboard too: the arrows scroll a wide diagram, + and
          - zoom it. */}
      <div
        ref={scroller}
        role="group"
        aria-label={t("schema.label")}
        tabIndex={0}
        data-scroll=""
        onKeyDown={(event) => {
          if (event.key === "+" || event.key === "=") zoomTo(zoom + ZOOM_STEP);
          else if (event.key === "-") zoomTo(zoom - ZOOM_STEP);
          else if (event.key === "0") zoomTo(1);
        }}
        onPointerDown={grab}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        className="max-h-[70dvh] overflow-auto rounded-xl border bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div
            className="relative origin-top-left"
            style={{ width, height, transform: `scale(${zoom})` }}
          >
            <svg
              aria-hidden
              width={width}
              height={height}
              className="absolute inset-0 text-muted-foreground"
            >
              <g transform={`translate(${MARGIN} ${MARGIN})`}>
                {diagram.relations.map((relation) => {
                  const path = pathOf(relation, byName);
                  const on = touches(relation, hovered);
                  return (
                    <g
                      key={`${relation.from}.${relation.columns.join(",")}`}
                      className={cn(
                        "transition-opacity duration-base",
                        hovered && !on && "opacity-30",
                        on && "text-primary",
                      )}
                    >
                      <path
                        d={path.d}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={on ? 2.5 : 1.5}
                      />
                      <text
                        x={path.start.x}
                        y={path.start.y}
                        className="fill-current text-[0.625rem]"
                      >
                        {relation.one ? "1" : "N"}
                      </text>
                      <text x={path.end.x} y={path.end.y} className="fill-current text-[0.625rem]">
                        1
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
            {diagram.tables.map((placed) => (
              <TableBox
                key={placed.table.name}
                placed={placed}
                hovered={hovered}
                onHover={setHovered}
                linked={linked.has(placed.table.name)}
                extension={extensionTables.get(placed.table.name)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>
          <abbr className="mr-1 rounded bg-primary/12 px-1 font-mono font-semibold text-primary no-underline">
            PK
          </abbr>
          {t("primaryKey")}
        </span>
        <span>
          <abbr className="mr-1 rounded bg-muted px-1 font-mono font-semibold text-foreground no-underline">
            FK
          </abbr>
          {t("foreignKey")}
        </span>
      </div>
      <section aria-labelledby="mcd-relations" className="flex flex-col gap-1.5">
        <h3 id="mcd-relations" className="text-sm font-semibold">
          {t("schema.relations")}
        </h3>
        {diagram.relations.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("schema.noRelation")}</p>
        ) : (
          <ul className="flex flex-col gap-1 font-mono text-xs">
            {diagram.relations.map((relation) => (
              <li key={`${relation.from}.${relation.columns.join(",")}`}>
                {relationSaid(relation)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
        <p className="text-sm text-muted-foreground">{t("schema.hint")}</p>
        <Link
          {...projectEditorLink(project, { branch })}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <CodeXml aria-hidden /> {t("schema.edit")}
        </Link>
      </div>
    </div>
  );
}
