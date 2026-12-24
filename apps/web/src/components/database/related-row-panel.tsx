import { ArrowLeft, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useListEnvironmentRows } from "#src/api/generated/api";
import type {
  AdminRowsRowsItem,
  AdminTablesTablesItem,
  AdminTablesTablesItemColumnsItem,
} from "#src/api/generated/api.schemas";
import { shortType } from "#src/components/database/column-kinds";
import { cellText, instantOf } from "#src/components/database/column-kinds";
import { InstantValue } from "#src/components/database/instant-value";
import { usePointedLabels } from "#src/components/database/relation-field";
import { type Relation, relationOf } from "#src/components/database/relations";
import { keySaid } from "#src/components/database/row-panel";
import { JsonPreview } from "#src/components/json-preview";
import { LoadError } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { DrawerEdge, useDrawerWidth } from "#src/components/ui/drawer-edge";
import { IconButton } from "#src/components/ui/icon-button";
import { textLink } from "#src/components/ui/text-link";
import { TypeBadge } from "#src/components/ui/type-badge";
import { ValueChip } from "#src/components/ui/value-chip";
import type { EnvironmentPlace } from "#src/lib/links";
import { failureOf, retryUnlessEnvironment } from "#src/lib/runs/runs";
import { cn } from "#src/lib/utils";

/** A row a value points at: its table, and the column and value that find it there. */
export interface RelatedRow {
  table: AdminTablesTablesItem;
  column: string;
  value: string;
}

/**
 * The row a relation points at, in a drawer over the page, its values read only. A value of it
 * that points at another row opens that row in the same drawer, and « Back » returns to the one
 * before, as far as the first; « Open the table » leads to the rows of its table, where this one
 * is filtered. Escape closes the drawer, and the others under it with it (R54, 21 Dec feedback).
 */
export function RelatedRowPanel({
  ids,
  revision,
  tables,
  stack,
  onOpen,
  onBack,
  onOpenTable,
  onClose,
}: {
  ids: EnvironmentPlace;
  revision: number;
  /** The tables of the code, which the relations of the row point at. */
  tables: readonly AdminTablesTablesItem[];
  /** The rows opened one from another: the last is shown, the first is where it began. */
  stack: readonly RelatedRow[];
  /** Opens the row a value of the shown one points at, above it. */
  onOpen: (row: RelatedRow) => void;
  onBack: () => void;
  onOpenTable: (row: RelatedRow) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(["database", "common"]);
  const shown = stack.at(-1)!;
  const heading = useRef<HTMLHeadingElement>(null);
  const size = useDrawerWidth("data-related-row");
  const rows = useListEnvironmentRows(
    ids.projectId,
    ids.environmentId,
    shown.table.name,
    {
      limit: 1,
      filter: JSON.stringify([{ column: shown.column, op: "eq", value: shown.value }]),
    },
    { query: { retry: retryUnlessEnvironment } },
  );
  const row = rows.data?.rows[0];
  const relations = useMemo(
    () =>
      new Map(
        shown.table.columns.flatMap((column) => {
          const relation = relationOf(tables, shown.table, column.name);
          return relation ? [[column.name, relation] as const] : [];
        }),
      ),
    [tables, shown.table],
  );
  const pointed = usePointedLabels(ids, revision, relations, row ? [row] : undefined);

  // Another row: the focus on its title, from which Tab reaches its values.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [shown.table.name, shown.column, shown.value]);
  useEffect(() => {
    // Before the panel of the row under it, which closes on the same key: this one is on top.
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  }, [onClose]);

  const title = t("related.title", {
    table: shown.table.name,
    key: row ? keySaid(shown.table, row) : shown.value,
  });
  return (
    <section
      aria-labelledby="data-related-row"
      className="fixed top-(--header-h) right-0 bottom-0 z-30 flex w-[min(var(--pane-w,26rem),calc(100vw-2rem))] flex-col border-l bg-card pr-(--safe-right) pb-(--safe-bottom) shadow-[-16px_0_40px_-8px_var(--pane-shadow)] [--pane-shadow:var(--edge-shadow)] dark:[--pane-shadow:oklch(0_0_0/0.85)]"
      style={size.width === undefined ? undefined : { width: size.width }}
    >
      <DrawerEdge label={t("related.width")} size={size} />
      <div className="flex items-start gap-2 border-b p-3">
        {stack.length > 1 && (
          <IconButton size="icon-sm" label={t("related.back")} onClick={onBack}>
            <ArrowLeft aria-hidden />
          </IconButton>
        )}
        <CutText
          as="h2"
          ref={heading}
          id="data-related-row"
          tabIndex={-1}
          className="min-w-0 flex-1 truncate font-mono text-sm font-semibold outline-none"
          title={title}
        >
          {title}
        </CutText>
        <IconButton size="icon-sm" label={t("common:actions.close")} onClick={onClose}>
          <X aria-hidden />
        </IconButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3" data-scroll="">
        {!rows.data ? (
          rows.isError ? (
            <LoadError onRetry={rows.refetch}>{failureOf(rows.error)}</LoadError>
          ) : (
            <p className="text-sm text-muted-foreground">{t("related.loading")}</p>
          )
        ) : row === undefined ? (
          <p className="text-sm text-muted-foreground">
            {t("related.gone", {
              table: shown.table.name,
              column: shown.column,
              value: shown.value,
            })}
          </p>
        ) : (
          <dl className="flex flex-col gap-3">
            {/* A private column stays out of a drawer opened by a click: its table shows it on request. */}
            {shown.table.columns
              .filter((column) => !column.private)
              .map((column) => (
                <ValueLine
                  key={column.name}
                  column={column}
                  value={row[column.name]}
                  relation={relations.get(column.name)}
                  name={pointed.get(column.name)?.get(cellText(row[column.name]) ?? "")}
                  onOpen={onOpen}
                />
              ))}
          </dl>
        )}
      </div>
      <div className="flex justify-end border-t p-3">
        <Button variant="outline" onClick={() => onOpenTable(shown)}>
          {t("related.openTable", { table: shown.table.name })}
        </Button>
      </div>
    </section>
  );
}

/** A column of the row, its name and type above its value. */
function ValueLine({
  column,
  value,
  relation,
  name,
  onOpen,
}: {
  column: AdminTablesTablesItemColumnsItem;
  value: AdminRowsRowsItem[string];
  relation: Relation | undefined;
  /** What names the row it points at, when it is known. */
  name: string | undefined;
  onOpen: (row: RelatedRow) => void;
}) {
  const { t } = useTranslation("database");
  const text = cellText(value);
  const instant = instantOf(column.type, value);
  let shown: React.ReactNode;
  if (text === null) {
    shown = <span className="text-muted-foreground italic">null</span>;
  } else if (relation !== undefined && typeof value !== "object") {
    shown = (
      <CutText
        as="button"
        title={t("relation.rowIn", {
          value: name === undefined ? text : `${name} · ${text}`,
          table: relation.table.name,
        })}
        type="button"
        onClick={() => onOpen({ table: relation.table, column: relation.column, value: text })}
        className={cn(
          "hit-area flex max-w-full text-left",
          textLink,
          name !== undefined && "font-sans",
        )}
      >
        <span className="truncate">{name ?? text}</span>
      </CutText>
    );
  } else if ((column.values ?? []).length > 0 && typeof value === "string") {
    shown = <ValueChip>{value}</ValueChip>;
  } else if (typeof value === "object") {
    shown = <JsonPreview value={value} wrap />;
  } else if (instant !== undefined) {
    shown = <InstantValue iso={instant} written={text} />;
  } else {
    shown = <span className="break-all">{text}</span>;
  }
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="font-mono text-xs">
        {column.name} <TypeBadge type={shortType(column.type)} className="font-normal" />
      </dt>
      <dd className="font-mono text-xs">{shown}</dd>
    </div>
  );
}
