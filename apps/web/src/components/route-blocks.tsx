import type { IndexedTable, IndexedWorkflow, OutlineNode, RouteBlock } from "@repo/element-index";
import {
  Database,
  type LucideIcon,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Workflow,
  Eraser,
} from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { columnsOf, exportOf, type RouteEdit } from "#src/components/route-dialogs";
import { Button } from "#src/components/ui/button";
import { Combobox } from "#src/components/ui/combobox";
import { Field, FieldError, FieldLabel } from "#src/components/ui/field";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

// Adding a block to a route, as adding a part to a workflow (mockup 5 of the simple routes): a
// menu under the « + », the kinds of block in groups, filtered as one types, with what the
// highlighted one does and the table it works on. The block is one statement of the method.

type Does = RouteBlock["does"];
type DatabaseBlock = Exclude<RouteBlock, { does: "launch" }>;
type Group = "data" | "calls";

const KINDS: { does: Does; group: Group; icon: LucideIcon }[] = [
  { does: "list", group: "data", icon: Database },
  { does: "read", group: "data", icon: Search },
  { does: "insert", group: "data", icon: Plus },
  { does: "update", group: "data", icon: Pencil },
  { does: "delete", group: "data", icon: Eraser },
  { does: "launch", group: "calls", icon: Workflow },
];

/** The name the code gives a table: `export const clientsTable`. */
const tableOptions = (tables: readonly IndexedTable[]) =>
  tables
    .filter((table) => exportOf(table) !== "")
    .map((table) => ({
      value: exportOf(table),
      label: table.label ?? table.name ?? exportOf(table),
    }));

/**
 * The module a controller imports a workflow from: `#src/…` inside one application, as the
 * generated projects write it; none from another application, which cannot import it.
 */
export function moduleOf(controller: string, workflow: string): string | undefined {
  const own = /^apps\/([^/]+)\/src\/(.+)\.ts$/.exec(workflow);
  return own && controller.startsWith(`apps/${own[1]}/src/`) ? `#src/${own[2]}` : undefined;
}

/** What chooses the table or the workflow of a block, and what that gives. */
function Target({
  does,
  tables,
  workflows,
  table,
  onTable,
  order,
  onOrder,
  workflow,
  onWorkflow,
}: {
  does: Does;
  tables: readonly IndexedTable[];
  workflows: readonly IndexedWorkflow[];
  table: string;
  onTable: (table: string) => void;
  order: string;
  onOrder: (column: string) => void;
  workflow: string;
  onWorkflow: (workflow: string) => void;
}) {
  const { t } = useTranslation("editor");
  const ids = { target: useId(), order: useId() };
  if (does === "launch") {
    return (
      <Field>
        <FieldLabel htmlFor={ids.target}>{t("flows.block.workflow")}</FieldLabel>
        <Combobox
          id={ids.target}
          mono
          options={workflows
            .filter((each) => each.declaredAs !== undefined)
            .map((each) => ({ value: each.declaredAs ?? "", label: each.name ?? each.declaredAs }))}
          value={workflow}
          onValueChange={onWorkflow}
        />
      </Field>
    );
  }
  const chosen = tables.find((each) => exportOf(each) === table);
  return (
    <>
      <Field>
        <FieldLabel htmlFor={ids.target}>{t("flows.new.table")}</FieldLabel>
        <Combobox
          id={ids.target}
          options={tableOptions(tables)}
          value={table}
          onValueChange={(next) => {
            onTable(next);
            onOrder("");
          }}
        />
      </Field>
      {does === "list" && (
        <Field>
          <FieldLabel htmlFor={ids.order}>{t("flows.read.order")}</FieldLabel>
          <Combobox
            id={ids.order}
            mono
            options={[
              { value: "", label: t("flows.read.noOrder") },
              ...(chosen?.columns ?? []).map((column) => ({ value: column.name })),
            ]}
            value={order}
            onValueChange={onOrder}
          />
        </Field>
      )}
    </>
  );
}

/** The block a choice gives, or nothing while the table or the workflow is not chosen. */
function blockOf(
  does: Does,
  controller: string,
  table: string,
  order: string,
  workflow: string,
  workflows: readonly IndexedWorkflow[],
  tables: readonly IndexedTable[],
): RouteBlock | undefined {
  if (does === "launch") {
    const found = workflows.find((each) => each.declaredAs === workflow);
    const from = found && moduleOf(controller, found.path);
    return from ? { does, workflow, from } : undefined;
  }
  const columns = columnsOf(tables.find((each) => exportOf(each) === table));
  return table === ""
    ? undefined
    : { does, table, ...(columns ? { columns } : {}), ...(order === "" ? {} : { orderBy: order }) };
}

/** The menu that adds a block to a route, opened by a « + » of its chart. */
export function RouteBlockMenu({
  open,
  onOpenChange,
  anchor,
  where,
  path,
  tables,
  workflows,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: HTMLElement | undefined;
  where: string;
  /** The file of the controller. */
  path: string;
  tables: readonly IndexedTable[];
  workflows: readonly IndexedWorkflow[];
  /** Writes the block; what refused it, or nothing. */
  onAdd: (block: RouteBlock) => Promise<string | undefined>;
}) {
  const { t } = useTranslation("editor");
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Does>("list");
  const [table, setTable] = useState("");
  const [order, setOrder] = useState("");
  const [workflow, setWorkflow] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return KINDS.filter(
      (kind) =>
        words === "" ||
        t(`flows.block.kinds.${kind.does}.label`).toLowerCase().includes(words) ||
        t(`flows.block.kinds.${kind.does}.does`).toLowerCase().includes(words),
    );
  }, [query, t]);
  const current = shown.find((kind) => kind.does === active) ?? shown[0];
  const block = current && blockOf(current.does, path, table, order, workflow, workflows, tables);
  const add = async () => {
    if (!block || busy) return;
    setBusy(true);
    const why = await onAdd(block);
    setBusy(false);
    setError(why);
    if (why === undefined) onOpenChange(false);
  };
  const onKeyDown = (key: KeyboardEvent) => {
    if (key.key === "Enter") {
      key.preventDefault();
      void add();
    } else if (key.key === "ArrowDown" || key.key === "ArrowUp") {
      key.preventDefault();
      const at = shown.findIndex((kind) => kind === current);
      const next = shown[at + (key.key === "ArrowDown" ? 1 : -1)];
      if (next) setActive(next.does);
    }
  };
  return (
    <PopoverRoot open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <PopoverPopup
        anchor={anchor}
        label={t("flows.block.title", { where })}
        initialFocus={field}
        finalFocus={() => (anchor?.isConnected ? anchor : true)}
        className="flex max-h-(--available-height) w-[min(42.5rem,calc(100vw-1rem))] flex-col p-0"
      >
        <div className="border-b p-2">
          <label className="flex h-8 items-center gap-2 rounded-lg border border-input px-2.5 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/14">
            <Search aria-hidden className="size-3.5 flex-none" />
            <input
              ref={field}
              role="combobox"
              aria-label={t("flows.block.filter")}
              aria-expanded
              aria-controls={`${id}-list`}
              value={query}
              placeholder={t("flows.block.filterHint")}
              onChange={(change) => {
                setQuery(change.target.value);
                setError(undefined);
              }}
              onKeyDown={onKeyDown}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <span className="flex-none text-[11px] whitespace-nowrap">{where}</span>
          </label>
        </div>
        <div className="flex max-h-[min(26rem,60vh)] min-h-0">
          <div
            id={`${id}-list`}
            role="listbox"
            aria-label={t("flows.block.kindsLabel")}
            className="flex w-60 flex-none flex-col overflow-y-auto border-r px-1.5 pt-0.5 pb-2"
          >
            {shown.length === 0 && (
              <p className="px-2.5 py-3 text-xs text-muted-foreground">
                {t("flows.block.none", { query: query.trim() })}
              </p>
            )}
            {(["data", "calls"] as const).map((group) => {
              const items = shown.filter((kind) => kind.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} role="group" className="flex flex-col gap-px">
                  <div className="h-6 px-2.5 pt-1.5 text-[10.5px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                    {t(`flows.block.groups.${group}`)}
                  </div>
                  {items.map((kind) => {
                    const chosen = kind === current;
                    return (
                      <div
                        key={kind.does}
                        role="option"
                        aria-selected={chosen}
                        onPointerMove={() => setActive(kind.does)}
                        onMouseDown={(press) => press.preventDefault()}
                        onClick={() => setActive(kind.does)}
                        className={cn(
                          "flex h-7 cursor-default items-center gap-2 rounded-md px-2.5 text-[13px] whitespace-nowrap",
                          chosen ? "bg-accent text-foreground" : "text-foreground/80",
                        )}
                      >
                        <kind.icon
                          aria-hidden
                          className={cn(
                            "size-[15px] flex-none",
                            chosen ? "text-primary" : "text-muted-foreground",
                          )}
                        />
                        <span>{t(`flows.block.kinds.${kind.does}.label`)}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {current && (
            <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
              <p className="text-[13px] font-medium">
                {t(`flows.block.kinds.${current.does}.label`)}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(`flows.block.kinds.${current.does}.does`)}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(`flows.block.kinds.${current.does}.when`)}
              </p>
              <Target
                does={current.does}
                tables={tables}
                workflows={workflows.filter((each) => moduleOf(path, each.path) !== undefined)}
                table={table}
                onTable={setTable}
                order={order}
                onOrder={setOrder}
                workflow={workflow}
                onWorkflow={setWorkflow}
              />
              {error !== undefined && <FieldError>{error}</FieldError>}
              <Button className="self-end" disabled={!block || busy} onClick={() => void add()}>
                {t("flows.block.add")}
              </Button>
            </div>
          )}
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}

/** The block a node of a route is, when the editor can change it: a query of one table. */
export function blockOfNode(node: OutlineNode): DatabaseBlock | undefined {
  if (node.kind !== "step" || !node.database) return undefined;
  const { operation, table, order } = node.database;
  if (
    operation !== "list" &&
    operation !== "read" &&
    operation !== "insert" &&
    operation !== "update" &&
    operation !== "delete"
  ) {
    return undefined;
  }
  const column = order && /\.(\w+)\)?$/.exec(order.code)?.[1];
  return { does: operation, table: table.local, ...(column ? { orderBy: column } : {}) };
}

/** What the chosen block of a route offers: change its table, or take it off. */
export function RouteBlockPanel({
  node,
  route,
  tables,
  onEdit,
  onClose,
}: {
  node: OutlineNode;
  route: string;
  tables: readonly IndexedTable[];
  onEdit: RouteEdit;
  onClose: () => void;
}) {
  const { t } = useTranslation("editor");
  const block = blockOfNode(node);
  const [table, setTable] = useState(block?.table ?? "");
  const [order, setOrder] = useState(block?.orderBy ?? "");
  const [refused, setRefused] = useState<string>();
  const [busy, setBusy] = useState(false);
  const send = async (edit: Parameters<RouteEdit>[0]) => {
    setBusy(true);
    const why = await onEdit(edit);
    setBusy(false);
    setRefused(why);
    if (why === undefined) onClose();
  };
  return (
    <aside
      aria-label={t("flows.block.panel")}
      className="absolute top-3 right-3 z-20 flex w-72 flex-col gap-3 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg"
    >
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {block ? t(`flows.block.kinds.${block.does}.label`) : t("flows.block.other")}
        </h3>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t("flows.block.close")}
        </Button>
      </div>
      {block && (
        <>
          <Target
            does={block.does}
            tables={tables}
            workflows={[]}
            table={table}
            onTable={setTable}
            order={order}
            onOrder={setOrder}
            workflow=""
            onWorkflow={() => undefined}
          />
          <Button
            variant="outline"
            disabled={
              busy || table === "" || (table === block.table && order === (block.orderBy ?? ""))
            }
            onClick={() =>
              void send({
                kind: "route-block-set",
                route,
                at: node.at.from,
                block: {
                  does: block.does,
                  table,
                  ...(columnsOf(tables.find((each) => exportOf(each) === table))
                    ? { columns: columnsOf(tables.find((each) => exportOf(each) === table)) }
                    : {}),
                  ...(order === "" ? {} : { orderBy: order }),
                },
              })
            }
          >
            <Send aria-hidden className="size-3.5" />
            {t("flows.block.apply")}
          </Button>
        </>
      )}
      {refused !== undefined && <FieldError>{refused}</FieldError>}
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => void send({ kind: "route-block-remove", route, at: node.at.from })}
      >
        <Trash2 aria-hidden className="size-3.5" />
        {t("flows.block.remove")}
      </Button>
    </aside>
  );
}
