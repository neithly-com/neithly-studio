import type { Fields, NodeCall, SchemaField, StepInputs, Value } from "@repo/element-index";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useListExtensions } from "#src/api/generated/api";
import type { KnownNode } from "#src/components/extension-nodes/known-nodes";
import { chipsOf, typeWords } from "#src/components/field-table";
import { InCode, type MakeEdit, type PartAt } from "#src/components/organigram/part-settings";
import {
  fieldsPlaced,
  listOfColumn,
  TrashButton,
  ValueEditor,
  type ValuesContext,
} from "#src/components/organigram/part-values";
import { i18n } from "#src/i18n/i18n";

// The form of a step that runs a node of an extension (ADR 0068): a value per field of its input,
// built from the schema the node declares, in place of the code of its call.

/** « Basic Auth » of `neithly-com--basic-auth`, for an extension this instance does not have. */
const nameOfKey = (key: string) =>
  key
    .slice(key.indexOf("--") + 2)
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/** The extension of a node, then what the node does. */
export function NodeSummary({ node }: { node: KnownNode }) {
  const extensions = useListExtensions({ query: { staleTime: 300_000, retry: false } });
  const name = extensions.data?.extensions.find((one) => one.id === node.extension)?.name;
  return (
    <p className="text-xs text-muted-foreground">
      <span className="font-medium text-foreground">{name ?? nameOfKey(node.extension)}</span>
      {" · "}
      {node.does}
    </p>
  );
}

/**
 * Whether a step is given only what it hands to its node under the same names: its « Entrées »
 * would repeat the fields of the form.
 */
export const handsOver = (inputs: StepInputs | undefined) =>
  inputs !== undefined &&
  "values" in inputs &&
  inputs.values.every(({ name, value }) => value?.kind === "reference" && value.code === name);

/** The length of a text in words: « 10 caractères au moins ». */
function lengthWords({ min, max }: SchemaField) {
  const [from, to] = [min?.value, max?.value];
  if (from !== undefined && to !== undefined) {
    return from === to
      ? i18n.t("parts:extensionNode.length.exactly", { count: from })
      : i18n.t("parts:extensionNode.length.between", { min: from, max: to });
  }
  if (from !== undefined) return i18n.t("parts:extensionNode.length.atLeast", { count: from });
  return to === undefined ? undefined : i18n.t("parts:extensionNode.length.atMost", { count: to });
}

/** What a field takes: its type, then its constraints. */
function hintOf(field: SchemaField): ReactNode {
  const { min: _min, max: _max, ...unbounded } = field;
  const said = [
    typeWords(field),
    ...(field.type === "text"
      ? [lengthWords(field), ...chipsOf(unbounded).map((chip) => chip.label)]
      : chipsOf(field).map((chip) => chip.label)),
  ].filter((words) => words !== undefined);
  return said.length === 0 ? undefined : (
    <span className="inline-block first-letter:uppercase">{said.join(" · ")}</span>
  );
}

/** A text the add menu left empty is still to give, as a field with no value. */
const isEmpty = (value: Value) => value.kind === "fixed" && value.fixed === "";

/**
 * A field per input of the node, then those the call gives that the node does not know, which can
 * only go: the type check refuses them. An optional field is taken off with its trash can.
 */
export function NodeForm({
  node,
  call,
  part,
  context,
  readOnly,
  disabled,
  onEdit,
}: {
  node: KnownNode;
  call: NodeCall;
  part: PartAt;
  context: ValuesContext;
  /** Read only: nothing is taken off, and the buttons that would are not shown. */
  readOnly: boolean;
  /** Nothing written: read only, or a merge on its way, which keeps what is typed. */
  disabled: boolean;
  onEdit: MakeEdit;
}) {
  const { t } = useTranslation("parts");
  const at = call.at.from;
  // Its method's names, and what run has at the call of the step, which the writer passes to it.
  const names = useMemo(
    () => context.namesAt(at, part.undo ? undefined : part.at),
    [context, at, part.at, part.undo],
  );
  const input: Fields = call.input ?? { fields: [] };
  if ("code" in input) return <InCode code={input.code} then={t("inCode.it")} />;
  const given = new Map(input.fields.map((field) => [field.name, field.value]));
  const { completeFor, showFor } = fieldsPlaced(context, part, "input");
  const unknown = input.fields.filter((field) =>
    node.fields.every((one) => one.name !== field.name),
  );
  const field = (name: string, schema: SchemaField | undefined) => {
    const value = given.get(name);
    const label = node.fieldLabels.get(name) ?? name;
    const required = schema !== undefined && !schema.optional;
    return (
      <div key={name} data-field={name}>
        <ValueEditor
          label={label}
          tag={required ? t("extensionNode.required") : undefined}
          value={required && value && isEmpty(value) ? undefined : value}
          expected={schema}
          list={schema?.array ? listOfColumn(schema) : undefined}
          names={names}
          inputFields={context.inputFields}
          hint={schema ? hintOf(schema) : t("extensionNode.unknownField")}
          disabled={disabled}
          complete={completeFor?.(name)}
          onShowCode={showFor?.(name)}
          onCommit={(next) => onEdit({ kind: "field", ...part, in: "input", name, value: next })}
          action={
            <span className="flex items-center gap-1">
              {/* The name the code has, when the label is not it. */}
              {label !== name && (
                <code className="font-mono text-xs text-muted-foreground">{name}</code>
              )}
              {!required && value !== undefined && !readOnly && (
                <TrashButton
                  label={t("fields.remove", { name: label })}
                  disabled={disabled}
                  onClick={() =>
                    void onEdit({ kind: "field", ...part, in: "input", name, value: undefined })
                  }
                />
              )}
            </span>
          }
        />
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      {node.fields.map((schema) => field(schema.name, schema))}
      {unknown.map(({ name }) => field(name, undefined))}
    </div>
  );
}
