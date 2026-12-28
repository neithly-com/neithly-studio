import { Menu } from "@base-ui/react/menu";
import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { Ellipsis, GripVertical, Trash2 } from "lucide-react";
import { type DragEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { useListEnvironmentRows, useListProjects } from "#src/api/generated/api";
import {
  DocumentField,
  newRow,
  useExtensionDocument,
  type Where,
} from "#src/components/extension-screens/document-field";
import { useOpener } from "#src/components/extension-screens/screen-open";
import { Button } from "#src/components/ui/button";
import { FieldError } from "#src/components/ui/field";
import { IconButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { readAt, writeAt } from "#src/lib/extension-screens";
import { useCanWrite } from "#src/lib/rights";
import { usePressToDrag } from "#src/lib/ui/press-to-drag";
import { cn } from "#src/lib/utils";

type TreeComponent = Extract<ExtensionScreenComponent, { type: "tree" }>;
type Row = Record<string, unknown>;

const text = (row: Row, field: string) =>
  typeof row[field] === "string" ? (row[field] as string) : undefined;

/**
 * Cards nested by the `parent` field of the rows of an array of a document. A move is only a
 * write of that field, so it is a draft of the branch like any other write, and the places a card
 * may take are the tool's: never under itself, under one of its own descendants, or under a card
 * that is kept apart. A reader sees the tree and cannot drag, rename or open a menu.
 */
export function TreeView({ component, where }: { component: TreeComponent; where: Where }) {
  const { t, i18n } = useTranslation("screens");
  const canWrite = useCanWrite();
  const { available, document, replace } = useExtensionDocument(where, component.document);
  const [selected, setSelected] = useState<string>();
  const [renaming, setRenaming] = useState<string>();
  const [flat, setFlat] = useState(false);
  const [over, setOver] = useState<string>();
  const [dragged, setDragged] = useState<string>();
  // A drag starts only after a short press, so that a click never moves a card.
  const press = usePressToDrag();
  const { open: openDialog } = useOpener();
  if (!available) return null;

  const say = (words: Parameters<typeof sayIn>[1]) => sayIn(i18n.language, words, where.messages);
  const read = document.data ? readAt(document.data.value, component.path) : undefined;
  const rows: Row[] = (Array.isArray(read) ? read : [])
    .slice(0, component.maxItems)
    .filter((row): row is Row => typeof row === "object" && row !== null);
  const idOf = (row: Row) => text(row, component.id);
  // The card kept apart is a flag of the row, or the id named by a field of the root.
  const apartId = component.apart?.id
    ? readAt(document.data?.value, component.apart.id)
    : undefined;
  const isApart = (row: Row) =>
    component.apart?.when !== undefined
      ? row[component.apart.when] === true
      : typeof apartId === "string" && idOf(row) === apartId;
  /** Locked rows are neither moved nor removed, and the card kept apart is never removed. */
  const isLocked = (row: Row) => component.lock !== undefined && row[component.lock] === true;
  const ids = new Set(rows.flatMap((row) => idOf(row) ?? []));
  const parentOf = (row: Row) => {
    const parent = text(row, component.parent);
    return parent !== undefined && ids.has(parent) ? parent : undefined;
  };
  const inTree = rows.filter((row) => !isApart(row));
  const apart = rows.filter(isApart);
  const childrenOf = (id: string | undefined) =>
    inTree.filter((row) => parentOf(row) === id && idOf(row) !== id);

  const descendantsOf = (id: string): Set<string> => {
    const found = new Set<string>();
    const walk = (of: string) => {
      for (const child of childrenOf(of)) {
        const childId = idOf(child);
        if (childId !== undefined && !found.has(childId)) {
          found.add(childId);
          walk(childId);
        }
      }
    };
    walk(id);
    return found;
  };
  /** The places a card may take: the tool's rule, whatever the extension wrote. */
  const placesFor = (id: string) => {
    const forbidden = descendantsOf(id);
    forbidden.add(id);
    return inTree.filter((row) => {
      const rowId = idOf(row);
      return rowId !== undefined && !forbidden.has(rowId);
    });
  };

  const write = (next: Row[]) => {
    const all: unknown[] = Array.isArray(read) ? [...read] : [];
    // Rows beyond `maxItems` or without a shape stay as they were.
    const kept = all.slice(rows.length);
    return replace(writeAt(document.data?.value, component.path, [...next, ...kept]));
  };
  const move = (id: string, parent: string | undefined) => {
    const target = placesFor(id).some((row) => idOf(row) === parent);
    const moving = rows.find((row) => idOf(row) === id);
    if (moving === undefined || isLocked(moving) || isApart(moving)) return;
    if (parent !== undefined && !target) return;
    void write(
      rows.map((row) => {
        if (idOf(row) !== id) return row;
        const { [component.parent]: _gone, ...rest } = row;
        return parent === undefined ? rest : { ...rest, [component.parent]: parent };
      }),
    );
  };
  const rename = (id: string, value: string) => {
    setRenaming(undefined);
    if (value.trim() === "") return;
    void write(
      rows.map((row) =>
        idOf(row) === id ? { ...row, [component.card.title]: value.trim() } : row,
      ),
    );
  };
  const remove = (id: string) => {
    const above = rows.find((row) => idOf(row) === id);
    if (above === undefined || isLocked(above) || isApart(above)) return;
    const up = parentOf(above);
    // Its children go up one place: removing a card never removes what is under it.
    const left = rows
      .filter((row) => idOf(row) !== id)
      .map((row) => {
        if (text(row, component.parent) !== id) return row;
        const { [component.parent]: _gone, ...rest } = row;
        return up === undefined ? rest : { ...rest, [component.parent]: up };
      });
    // What the card owns in the same document goes with it (its rules, say), in the same draft.
    let value = writeAt(document.data?.value, component.path, [
      ...left,
      ...(Array.isArray(read) ? read.slice(rows.length) : []),
    ]);
    for (const path of component.removeAlso ?? []) {
      value = withoutPath(value, path.replaceAll("{id}", id).split("."));
    }
    void replace(value);
    if (selected === id) setSelected(undefined);
  };
  const canAdd = component.actions.includes("add") && component.add !== undefined;
  // Added to a list that was not read, a card would be saved as the whole document.
  const unread = document.isError && document.data === undefined;
  const add = (parent: string | undefined) => {
    const base = newRow(
      component.add?.default,
      i18n.language,
      where.messages,
      component.card.title,
      rows,
    );
    const made = typeof base === "object" && base !== null ? (base as Row) : {};
    const fresh: Row = { ...made };
    if (idOf(fresh) === undefined) fresh[component.id] = crypto.randomUUID().slice(0, 8);
    if (parent !== undefined) fresh[component.parent] = parent;
    void write([...rows, fresh]);
    setSelected(idOf(fresh));
  };

  const dragStart = (event: DragEvent, id: string) => {
    if (!press.allows(event)) return;
    setDragged(id);
    event.dataTransfer.setData("text/plain", id);
    event.dataTransfer.effectAllowed = "move";
  };
  const dropOn = (event: DragEvent, parent: string) => {
    event.preventDefault();
    setOver(undefined);
    const id = event.dataTransfer.getData("text/plain");
    if (id !== "") move(id, parent);
  };

  const card = (row: Row, standsApart: boolean) => {
    const id = idOf(row);
    if (id === undefined) return null;
    const title = text(row, component.card.title) ?? id;
    const subtitle = component.card.subtitle ? text(row, component.card.subtitle) : undefined;
    const open = selected === id;
    const locked = isLocked(row);
    const places = component.movable && !standsApart && !locked ? placesFor(id) : [];
    const index = rows.indexOf(row);
    return (
      <li key={id} className="flex flex-col gap-2">
        <div
          draggable={canWrite && component.movable && !standsApart && !locked}
          onPointerDown={press.onPointerDown}
          onDragStart={(event) => dragStart(event, id)}
          onDragEnd={() => {
            setDragged(undefined);
            setOver(undefined);
          }}
          onDragOver={(event) => {
            // Only a valid place lights up: the tool's rule, never a cycle.
            if (standsApart || !canWrite || dragged === undefined) return;
            if (!placesFor(dragged).some((row) => idOf(row) === id)) return;
            event.preventDefault();
            setOver(id);
          }}
          onDragLeave={() => setOver(undefined)}
          onDrop={(event) => !standsApart && canWrite && dropOn(event, id)}
          data-card={id}
          className={cn(
            "flex items-center gap-2 rounded-md border bg-card px-3 py-2",
            open && "border-primary",
            over === id && "ring-2 ring-primary",
            dragged === id && "opacity-50",
          )}
        >
          {canWrite && component.movable && !standsApart && !locked && (
            <GripVertical aria-hidden className="size-4 text-muted-foreground" />
          )}
          <button
            type="button"
            className="flex min-w-0 flex-1 flex-col items-start text-left"
            aria-pressed={open}
            onClick={() => setSelected(open ? undefined : id)}
          >
            {renaming === id ? (
              <Input
                autoFocus
                defaultValue={title}
                aria-label={t("tree.rename")}
                onClick={(event) => event.stopPropagation()}
                onBlur={(event) => rename(id, event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") rename(id, event.currentTarget.value);
                  if (event.key === "Escape") setRenaming(undefined);
                }}
              />
            ) : (
              <span className="text-sm font-medium">{title}</span>
            )}
            {(subtitle || component.card.count) && (
              <span className="flex gap-1.5 text-xs text-muted-foreground">
                {component.card.count && (
                  <PeopleCount projectId={where.projectId} count={component.card.count} id={id} />
                )}
                {subtitle && component.card.count && <span aria-hidden>·</span>}
                {subtitle && <span>{subtitle}</span>}
              </span>
            )}
          </button>
          {(component.card.badges ?? []).map(
            (badge) =>
              row[badge.when] === true && (
                <span key={badge.when} className="rounded-md border px-1.5 text-xs">
                  {say(badge.text)}
                </span>
              ),
          )}
          {standsApart && component.apart?.badge && (
            <span className="rounded-md border px-1.5 text-xs">{say(component.apart.badge)}</span>
          )}
          {canWrite &&
            (component.actions.length > 0 ||
              (component.menu?.length ?? 0) > 0 ||
              places.length > 0) && (
              <MenuRoot>
                <Menu.Trigger
                  render={<IconButton label={t("tree.menu", { name: title })} variant="ghost" />}
                >
                  <Ellipsis aria-hidden />
                </Menu.Trigger>
                <MenuPopup className="min-w-48">
                  {component.actions.includes("rename") && (
                    <Menu.Item className={menuItem} onClick={() => setRenaming(id)}>
                      {t("tree.rename")}
                    </Menu.Item>
                  )}
                  {component.actions.includes("add") && component.add && !standsApart && (
                    <Menu.Item className={menuItem} onClick={() => add(id)}>
                      {say(component.add.label)}
                    </Menu.Item>
                  )}
                  {component.movable && !standsApart && !locked && (
                    <>
                      <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                      <div className="px-2 py-1 text-xs text-muted-foreground">
                        {t("tree.placeUnder")}
                      </div>
                      <Menu.Item className={menuItem} onClick={() => move(id, undefined)}>
                        {t("tree.topLevel")}
                      </Menu.Item>
                      {places.map((place) => (
                        <Menu.Item
                          key={idOf(place)}
                          className={menuItem}
                          onClick={() => move(id, idOf(place))}
                        >
                          {text(place, component.card.title) ?? idOf(place)}
                        </Menu.Item>
                      ))}
                    </>
                  )}
                  {(component.menu ?? []).map((item) => (
                    <Menu.Item
                      key={item.opens}
                      className={cn(menuItem, item.tone === "danger" && "text-status-failed")}
                      onClick={() =>
                        openDialog({
                          id: item.opens,
                          vars: { node: `${component.path}.${index}` },
                          removeNode: () => remove(id),
                        })
                      }
                    >
                      {say(item.label)}
                    </Menu.Item>
                  ))}
                  {component.actions.includes("remove") && !standsApart && !locked && (
                    <>
                      <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                      <Menu.Item
                        className={cn(menuItem, "text-status-failed")}
                        onClick={() => remove(id)}
                      >
                        <Trash2 aria-hidden className="size-4" />
                        {t("tree.remove")}
                      </Menu.Item>
                    </>
                  )}
                </MenuPopup>
              </MenuRoot>
            )}
        </div>
        {!flat && !standsApart && childrenOf(id).length > 0 && (
          // The line at the left says whose cards these are.
          <ul className="ml-4 flex flex-col gap-2 border-l pl-4">
            {childrenOf(id).map((child) => card(child, false))}
          </ul>
        )}
      </li>
    );
  };

  const index = selected === undefined ? -1 : rows.findIndex((row) => idOf(row) === selected);
  const selectedRow = index >= 0 ? rows[index] : undefined;
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-72 flex-1 flex-col gap-3">
        {document.isError && <FieldError>{t("field.loadFailed")}</FieldError>}
        {(component.views || (canWrite && (component.movable || canAdd))) && (
          <div className="flex items-center justify-between gap-3">
            {component.views ? (
              <div role="group" aria-label={t("tree.views")} className="flex gap-1.5">
                <ToggleChip pressed={flat} onPressedChange={() => setFlat(true)}>
                  {t("tree.viewList")}
                </ToggleChip>
                <ToggleChip pressed={!flat} onPressedChange={() => setFlat(false)}>
                  {t("tree.viewTree")}
                </ToggleChip>
              </div>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {canWrite && component.movable && (
                <MenuRoot>
                  <Menu.Trigger
                    render={
                      <Button variant="outline" size="sm" disabled={selectedRow === undefined} />
                    }
                  >
                    {t("tree.placeUnder")}
                  </Menu.Trigger>
                  <MenuPopup className="min-w-48">
                    <Menu.Item
                      className={menuItem}
                      onClick={() => selected !== undefined && move(selected, undefined)}
                    >
                      {t("tree.topLevel")}
                    </Menu.Item>
                    {(selected === undefined ? [] : placesFor(selected)).map((place) => (
                      <Menu.Item
                        key={idOf(place)}
                        className={menuItem}
                        onClick={() => selected !== undefined && move(selected, idOf(place))}
                      >
                        {text(place, component.card.title) ?? idOf(place)}
                      </Menu.Item>
                    ))}
                  </MenuPopup>
                </MenuRoot>
              )}
              {canWrite && canAdd && component.add && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={unread}
                  onClick={() => add(undefined)}
                >
                  {say(component.add.label)}
                </Button>
              )}
            </div>
          </div>
        )}
        <ul className="flex flex-col gap-2">
          {flat
            ? rows.filter((row) => !apart.includes(row)).map((row) => card(row, false))
            : childrenOf(undefined).map((row) => card(row, false))}
        </ul>
        {apart.length > 0 && component.apart && (
          <div className="flex flex-col gap-2 border-t pt-3">
            <span className="text-xs text-muted-foreground">{say(component.apart.label)}</span>
            <ul className="flex flex-col gap-2">{apart.map((row) => card(row, true))}</ul>
          </div>
        )}
      </div>
      {component.detail && index >= 0 && (
        <div className="flex min-w-64 flex-1 flex-col gap-3 rounded-md border p-3">
          {component.detail.map((field) => (
            <DocumentField
              key={field.path}
              where={where}
              component={{ ...field, document: component.document }}
              vars={{ node: `${component.path}.${index}` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * "9 people on Dev": the rows of a table whose column holds the id of the card, counted on Dev with
 * a page of one row (the answer carries the total). Nothing is said while Dev cannot answer.
 */
function PeopleCount({
  projectId,
  count,
  id,
}: {
  projectId: string;
  count: { table: string; column: string };
  id: string;
}) {
  const { t } = useTranslation("screens");
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (one) => one.id === projectId || one.slug === projectId,
  );
  const dev = project?.environments.find((environment) => environment.slug === "dev")?.id;
  const rows = useListEnvironmentRows(
    project?.id ?? projectId,
    dev ?? "",
    count.table,
    {
      limit: 1,
      filter: JSON.stringify([{ column: count.column, op: "eq", value: id }]),
    },
    { query: { enabled: dev !== undefined, retry: false } },
  );
  if (!rows.data) return null;
  return <span>{t("tree.people", { count: rows.data.total })}</span>;
}

/** A copy of the document without what the path names; `*` stands for every key at its level. */
function withoutPath(document: unknown, path: string[]): unknown {
  const [head, ...rest] = path;
  if (head === undefined || typeof document !== "object" || document === null) return document;
  if (Array.isArray(document)) return document;
  const object = { ...(document as Row) };
  const keys = head === "*" ? Object.keys(object) : [head];
  for (const key of keys) {
    if (!Object.hasOwn(object, key) || ["__proto__", "prototype", "constructor"].includes(key)) {
      continue;
    }
    if (rest.length === 0) delete object[key];
    else object[key] = withoutPath(object[key], rest);
  }
  return object;
}
