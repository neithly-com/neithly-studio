import {
  comparesTwo,
  type Comparison,
  COMPARISONS,
  type ConditionGroup,
  type ConditionLeaf,
  conditionTree,
  MAX_CONDITION_DEPTH,
  moveCondition,
  type Test,
  TESTS,
  writeCondition,
} from "@repo/element-index";
import { GripVertical, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { FieldError } from "#src/components/ui/field";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Select } from "#src/components/ui/select";
import { usePressToDrag } from "#src/lib/ui/press-to-drag";
import { cn } from "#src/lib/utils";

// The condition of an If as a form (#518): comparisons of two pieces of code, or a name tested
// true or false, joined by and or or, as the filter of a read is built. Each change writes the
// whole condition from its tree; what the form cannot say (a call) stays in the Code view, where
// the switch is held.

/** The key of each comparison in `conditionForm.comparisons`: said in words, as a filter's. */
const COMPARISON_KEYS = {
  "===": "eq",
  "!==": "ne",
  ">": "gt",
  ">=": "gte",
  "<": "lt",
  "<=": "lte",
} as const satisfies Record<Comparison, string>;

/** A side of a condition, drawn by the drawer as any value (Référence, Valeur fixe, Expression). */
export type ConditionSide = (props: {
  label: string;
  /** The side as the code writes it. */
  code: string;
  /** Writes the condition with this side; says why it could not be. */
  onCode: (code: string) => Promise<string | undefined>;
}) => ReactNode;

/** Whether the form can say this condition: the Form side of the switch is then offered. */
export const canBeAForm = (code: string) => conditionTree(code) !== undefined;

type Item = ConditionLeaf | ConditionGroup;

/** The tree with the item at `path` replaced (or taken off when `next` is undefined). */
function replaced(group: ConditionGroup, path: number[], next: Item | undefined): ConditionGroup {
  const [index, ...rest] = path;
  if (index === undefined) return group;
  const items = [...group.items];
  const item = items[index];
  if (rest.length === 0) {
    if (next) items[index] = next;
    else items.splice(index, 1);
  } else if (item && "items" in item) {
    items[index] = replaced(item, rest, next);
  }
  return { ...group, items };
}

export function ConditionForm({
  code,
  disabled,
  side,
  onWrite,
}: {
  /** How a side is given: a value of the drawer, with the names it can refer to. */
  side: ConditionSide;
  /** The condition, as written. */
  code: string;
  disabled: boolean;
  /** Writes the condition; says why it could not be. */
  onWrite: (code: string) => Promise<string | undefined>;
}) {
  const { t } = useTranslation("parts");
  const tree = conditionTree(code);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // What is being dragged, by its path: dropped on a row, it moves to sit before it.
  const [dragged, setDragged] = useState<number[]>();
  const press = usePressToDrag();
  if (!tree) return null;
  /** Writes the tree; a side says its own refusal, under its field (`own`). */
  const write = async (next: ConditionGroup, own = false) => {
    // Taking off the last condition leaves `true`, the condition of a new If.
    setBusy(true);
    try {
      const why = await onWrite(writeCondition(next));
      setError(own ? undefined : why);
      return why;
    } finally {
      setBusy(false);
    }
  };
  // A border per level of group, so that a group in a group reads as one.
  const BORDERS = ["border-sky-500/60", "border-amber-500/60", "border-emerald-500/60"];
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
    draggable: !(disabled || busy),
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
  const connective = (level: ConditionGroup, here: number[]) =>
    level.items.length > 1 ? (
      // Its words beside it: a lone « ou » above the conditions says nothing.
      <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
        {t("conditionForm.connective")}
        <Select
          value={level.connective}
          disabled={disabled || busy}
          onChange={(event) =>
            void write(
              here.length === 0
                ? { ...tree, connective: event.target.value as "and" | "or" }
                : replaced(tree, here, {
                    ...level,
                    connective: event.target.value as "and" | "or",
                  }),
            )
          }
        >
          <option value="and">{t("connectives.and")}</option>
          <option value="or">{t("connectives.or")}</option>
        </Select>
      </label>
    ) : null;
  const adders = (level: ConditionGroup, here: number[], depth: number) => {
    const add = (item: Item) =>
      void write(
        here.length === 0
          ? { ...tree, items: [...tree.items, item] }
          : replaced(tree, here, { ...level, items: [...level.items, item] }),
      );
    const leaf: ConditionLeaf = { left: "value", operator: "===", right: "null" };
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" size="sm" disabled={disabled || busy} onClick={() => add(leaf)}>
          <Plus aria-hidden /> {t("conditionForm.add")}
        </Button>
        {depth < MAX_CONDITION_DEPTH && (
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || busy}
            onClick={() =>
              add({ connective: level.connective === "and" ? "or" : "and", items: [leaf, leaf] })
            }
          >
            <Plus aria-hidden /> {t("conditionForm.addGroup")}
          </Button>
        )}
      </div>
    );
  };
  const group = (level: ConditionGroup, path: number[], depth: number) => (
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
                role="presentation"
                aria-label={t("conditionForm.drag")}
                className="inline-flex shrink-0 cursor-grab touch-none text-muted-foreground"
              >
                <GripVertical aria-hidden className="size-4" />
              </span>
              {/* Above its conditions, one switch for them all (and or or), as in the feedback. */}
              <span className="mr-auto">{connective(item, here)}</span>
              <RemoveButton
                label={t("conditionForm.removeGroup")}
                disabled={disabled || busy}
                onClick={() => void write(replaced(tree, here, undefined))}
              />
            </div>
            {group(item, here, depth + 1)}
            {adders(item, here, depth + 1)}
          </div>
        ) : (
          // A condition as a filter of a read lays one out (#518, page 15): what is compared,
          // the comparison, then the value, each a field of the whole width.
          <div
            key={index}
            data-condition={index}
            data-condition-row
            role="group"
            aria-label={t("conditionForm.condition", { number: index + 1 })}
            className="flex items-start gap-2 rounded-lg border bg-muted/20 p-2"
            {...dragProps(here)}
          >
            <span
              {...gripProps(here)}
              role="presentation"
              aria-label={t("conditionForm.drag")}
              className="mt-1 inline-flex shrink-0 cursor-grab touch-none text-muted-foreground"
            >
              <GripVertical aria-hidden className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {side({
                label: t("conditionForm.left"),
                code: item.left,
                onCode: (left) => write(replaced(tree, here, { ...item, left }), true),
              })}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("conditionForm.operator")}
                </span>
                <Select
                  value={item.operator}
                  disabled={disabled || busy}
                  onChange={(event) => {
                    const operator = event.target.value as Comparison | Test;
                    // A test has one side; a comparison given to it starts against null.
                    const next: ConditionLeaf = (TESTS as readonly string[]).includes(operator)
                      ? { left: item.left, operator: operator as Test }
                      : {
                          left: item.left,
                          operator: operator as Comparison,
                          right: comparesTwo(item) ? item.right : "null",
                        };
                    void write(replaced(tree, here, next));
                  }}
                >
                  {COMPARISONS.map((operator) => (
                    <option key={operator} value={operator}>
                      {t(`conditionForm.comparisons.${COMPARISON_KEYS[operator]}`)}
                    </option>
                  ))}
                  {TESTS.map((test) => (
                    <option key={test} value={test}>
                      {t(`conditionForm.tests.${test}`)}
                    </option>
                  ))}
                </Select>
              </label>
              {comparesTwo(item) &&
                side({
                  label: t("conditionForm.right"),
                  code: item.right,
                  onCode: (right) => write(replaced(tree, here, { ...item, right }), true),
                })}
            </div>
            <RemoveButton
              label={t("conditionForm.remove")}
              disabled={disabled || busy}
              onClick={() => void write(replaced(tree, here, undefined))}
            />
          </div>
        );
      })}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      {tree.items.length === 0 && (
        <span className="text-xs text-muted-foreground">{t("conditionForm.always")}</span>
      )}
      {tree.items.length > 1 && <span>{connective(tree, [])}</span>}
      {group(tree, [], 0)}
      {adders(tree, [], 0)}
      <FieldError className="text-xs">{error}</FieldError>
    </div>
  );
}
