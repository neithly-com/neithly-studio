import {
  comparesTwo,
  type Comparison,
  COMPARISONS,
  type ConditionGroup,
  type ConditionLeaf,
  conditionTree,
  type Test,
  TESTS,
  writeCondition,
} from "@repo/element-index";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { ConditionBlocks } from "#src/components/ui/condition-blocks";
import { FieldError } from "#src/components/ui/field";
import { Select } from "#src/components/ui/select";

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

export function ConditionForm({
  code,
  disabled,
  side,
  start = "input",
  onWrite,
  loop = false,
}: {
  /** The condition of a loop: left empty, the loop never ends. */
  loop?: boolean;
  /** How a side is given: a value of the drawer, with the names it can refer to. */
  side: ConditionSide;
  /** The condition, as written. */
  code: string;
  /**
   * What a new condition tests: a name the code has there, so that the code written compiles. A
   * name no code declares (`value`) fails the checks with « Cannot find name ».
   */
  start?: string;
  disabled: boolean;
  /** Writes the condition; says why it could not be. */
  onWrite: (code: string) => Promise<string | undefined>;
}) {
  const { t } = useTranslation("parts");
  const tree = conditionTree(code);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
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
  return (
    <div className="flex flex-col gap-2">
      <ConditionBlocks<ConditionLeaf>
        tree={tree}
        disabled={disabled || busy}
        onChange={write}
        newLeaf={() => ({ left: start, operator: "===", right: "null" })}
        empty={
          <span className="text-xs text-muted-foreground">
            {t(loop ? "conditionForm.alwaysLoop" : "conditionForm.always")}
          </span>
        }
        renderLeaf={(item, change) => (
          // A condition as a filter of a read lays one out (#518, page 15): what is compared,
          // the comparison, then the value, each a field of the whole width.
          <>
            {side({
              label: t("conditionForm.left"),
              code: item.left,
              onCode: async (left) =>
                change({ ...item, left }, true) as Promise<string | undefined>,
            })}
            <ComparisonField
              item={item}
              disabled={disabled || busy}
              onChange={(next) => void change(next)}
            />
            {comparesTwo(item) &&
              side({
                label: t("conditionForm.right"),
                code: item.right,
                onCode: async (right) =>
                  change({ ...item, right }, true) as Promise<string | undefined>,
              })}
          </>
        )}
      />
      <FieldError className="text-xs">{error}</FieldError>
    </div>
  );
}

/** The comparison of a condition, with the help that says what an empty right side reads as. */
function ComparisonField({
  item,
  disabled,
  onChange,
}: {
  item: ConditionLeaf;
  disabled: boolean;
  onChange: (next: ConditionLeaf) => void;
}) {
  const { t } = useTranslation("parts");
  const helpId = useId();
  // The node is titled by what the code says: equal to nothing reads « is empty ». The help is
  // described by, not part of, the name of the select, so that this stays « Comparison ».
  const help =
    comparesTwo(item) &&
    item.right === "null" &&
    (item.operator === "===" || item.operator === "!==")
      ? t(item.operator === "===" ? "conditionForm.sameAsEmpty" : "conditionForm.sameAsNotEmpty")
      : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {t("conditionForm.operator")}
        </span>
        <Select
          value={item.operator}
          disabled={disabled}
          aria-describedby={help === undefined ? undefined : helpId}
          onChange={(event) => {
            const operator = event.target.value as Comparison | Test;
            // A test has one side; a comparison given to it starts against null.
            onChange(
              (TESTS as readonly string[]).includes(operator)
                ? { left: item.left, operator: operator as Test }
                : {
                    left: item.left,
                    operator: operator as Comparison,
                    right: comparesTwo(item) ? item.right : "null",
                  },
            );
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
      {help !== undefined && (
        <span id={helpId} className="text-xs text-muted-foreground">
          {help}
        </span>
      )}
    </div>
  );
}
