import { type ConditionGroup, MAX_CONDITION_DEPTH, moveCondition } from "@repo/element-index";
import { GripVertical, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Select } from "#src/components/ui/select";
import { usePressToDrag } from "#src/lib/ui/press-to-drag";
import { cn } from "#src/lib/utils";

// The blocks of a condition: conditions joined by and or or, in groups that nest, each dragged by
// its grip, added and removed. The condition of an If (#518) and the filters of the rows of a table
// (R51) are drawn by it, so that they work alike; what a condition is made of is theirs
// (`renderLeaf`), and so is where the tree is kept (`onChange`).

type Item<TLeaf extends object> = TLeaf | ConditionGroup<TLeaf>;

/** The tree with the item at `path` replaced (or taken off when `next` is undefined). */
export function replacedItem<TLeaf extends object>(
  group: ConditionGroup<TLeaf>,
  path: number[],
  next: Item<TLeaf> | undefined,
): ConditionGroup<TLeaf> {
  const [index, ...rest] = path;
  if (index === undefined) return group;
  const items = [...group.items];
  const item = items[index];
  if (rest.length === 0) {
    if (next) items[index] = next;
    else items.splice(index, 1);
  } else if (item && "items" in item) {
    items[index] = replacedItem(item, rest, next);
  }
  return { ...group, items };
}

/** What writes a change of the tree: it may say why it could not (`own`: its field says it). */
type Write<TLeaf extends object> = (
  tree: ConditionGroup<TLeaf>,
  own?: boolean,
) => Promise<string | undefined> | void;

// A border per level of group, so that a group in a group reads as one.
const BORDERS = ["border-sky-500/60", "border-amber-500/60", "border-emerald-500/60"];

export function ConditionBlocks<TLeaf extends object>({
  tree,
  disabled,
  onChange,
  renderLeaf,
  newLeaf,
  leafLabel,
  empty,
  maxItems,
}: {
  tree: ConditionGroup<TLeaf>;
  disabled: boolean;
  /** Keeps the tree; says why it could not. */
  onChange: Write<TLeaf>;
  /** The fields of a condition, and what changes it (`own`: its field says a refusal). */
  renderLeaf: (
    leaf: TLeaf,
    change: (next: TLeaf, own?: boolean) => Promise<string | undefined> | void,
    index: number,
  ) => ReactNode;
  /** A condition as a new one starts. */
  newLeaf: () => TLeaf;
  /** What names a condition to a screen reader: « Condition 2 ». */
  leafLabel?: (number: number) => string;
  /** What the tree says when it holds nothing. */
  empty?: ReactNode;
  /** The most items a group holds: past it, nothing is added to it. */
  maxItems?: number;
}) {
  const { t } = useTranslation("parts");
  // What is being dragged, by its path: dropped on a row, it moves to sit before it.
  const [dragged, setDragged] = useState<number[]>();
  const press = usePressToDrag();
  const write = onChange;
  const drop = (to: number[]) => {
    const from = dragged;
    setDragged(undefined);
    if (!from) return;
    const next = moveCondition(tree, from, to);
    if (next) void write(next);
  };
  /**
   * A row takes a dragged item dropped on it. Only its grip is draggable (`gripProps`): a row
   * that was itself draggable dragged the whole panel along when its fields were grabbed.
   */
  const dragProps = (here: number[]) => ({
    onDragOver: (event: React.DragEvent) => {
      if (dragged) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      drop(here);
    },
  });
  /** The grip an item is dragged by; the row it belongs to is what follows the pointer. */
  const gripProps = (here: number[]) => ({
    draggable: !disabled,
    onPointerDown: press.onPointerDown,
    onDragStart: (event: React.DragEvent) => {
      event.stopPropagation();
      // A click that slips is no drag: it starts after a short press (interface guide).
      if (!press.allows(event)) return;
      event.dataTransfer.effectAllowed = "move";
      const row = event.currentTarget.closest("[data-condition-row]");
      if (row) event.dataTransfer.setDragImage(row, 12, 12);
      setDragged(here);
    },
    onDragEnd: () => setDragged(undefined),
  });
  const connective = (level: ConditionGroup<TLeaf>, here: number[]) =>
    level.items.length > 1 ? (
      // Its words beside it: a lone « ou » above the conditions says nothing.
      <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
        {t("conditionForm.connective")}
        <Select
          compact
          value={level.connective}
          disabled={disabled}
          onChange={(event) => {
            const next = event.target.value as "and" | "or";
            void write(
              here.length === 0
                ? { ...tree, connective: next }
                : replacedItem(tree, here, { ...level, connective: next }),
            );
          }}
        >
          <option value="and">{t("connectives.and")}</option>
          <option value="or">{t("connectives.or")}</option>
        </Select>
      </label>
    ) : null;
  const adders = (level: ConditionGroup<TLeaf>, here: number[], depth: number) => {
    const add = (item: Item<TLeaf>) =>
      void write(
        here.length === 0
          ? { ...tree, items: [...tree.items, item] }
          : replacedItem(tree, here, { ...level, items: [...level.items, item] }),
      );
    const full = maxItems !== undefined && level.items.length >= maxItems;
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled || full}
          onClick={() => add(newLeaf())}
        >
          <Plus aria-hidden /> {t("conditionForm.add")}
        </Button>
        {depth < MAX_CONDITION_DEPTH && (
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || full}
            onClick={() =>
              add({
                connective: level.connective === "and" ? "or" : "and",
                items: [newLeaf(), newLeaf()],
              })
            }
          >
            <Plus aria-hidden /> {t("conditionForm.addGroup")}
          </Button>
        )}
      </div>
    );
  };
  const name = leafLabel ?? ((number: number) => t("conditionForm.condition", { number }));
  const group = (level: ConditionGroup<TLeaf>, path: number[], depth: number) => (
    <div className="flex flex-col gap-3">
      {level.items.map((item, index) => {
        const here = [...path, index];
        return "items" in item ? (
          <div
            key={index}
            role="group"
            data-condition-row
            aria-label={t("conditionForm.group")}
            className={cn("flex flex-col gap-2 rounded-md border-2 p-2", BORDERS[depth % 3])}
            {...dragProps(here)}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                {...gripProps(here)}
                aria-label={t("conditionForm.drag")}
                className="inline-flex shrink-0 cursor-grab touch-none text-muted-foreground"
              >
                <GripVertical aria-hidden className="size-4" />
              </span>
              {/* Above its conditions, one switch for them all (and or or), as in the feedback. */}
              <span className="mr-auto">{connective(item, here)}</span>
              <RemoveButton
                label={t("conditionForm.removeGroup")}
                disabled={disabled}
                onClick={() => void write(replacedItem(tree, here, undefined))}
              />
            </div>
            {group(item, here, depth + 1)}
            {adders(item, here, depth + 1)}
          </div>
        ) : (
          <div
            key={index}
            data-condition={index}
            data-condition-row
            role="group"
            aria-label={name(index + 1)}
            className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-2"
            {...dragProps(here)}
          >
            {/* The grip and the trash share a line of their own: the fields under it keep the whole width. */}
            <div className="flex items-center gap-2">
              <span
                {...gripProps(here)}
                aria-label={t("conditionForm.drag")}
                className="inline-flex shrink-0 cursor-grab touch-none text-muted-foreground"
              >
                <GripVertical aria-hidden className="size-4" />
              </span>
              <span aria-hidden className="mr-auto text-xs font-medium text-muted-foreground">
                {name(index + 1)}
              </span>
              <RemoveButton
                label={t("conditionForm.remove")}
                disabled={disabled}
                onClick={() => void write(replacedItem(tree, here, undefined))}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              {renderLeaf(item, (next, own) => write(replacedItem(tree, here, next), own), index)}
            </div>
          </div>
        );
      })}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      {tree.items.length === 0 && empty}
      {tree.items.length > 1 && <span>{connective(tree, [])}</span>}
      {group(tree, [], 0)}
      {adders(tree, [], 0)}
    </div>
  );
}
