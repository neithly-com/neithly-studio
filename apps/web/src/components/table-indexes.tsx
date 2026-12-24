import { canIgnoreCase, type TableColumn, type TableIndex } from "@repo/element-index";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
import { RemoveButton } from "#src/components/ui/icon-button";
import { MultiCombobox } from "#src/components/ui/multi-combobox";
import { Select } from "#src/components/ui/select";
import { WritersOnly } from "#src/components/writers-only";
import { useCanWrite } from "#src/lib/rights";

// The uniqueness over several columns and the indexes of a table (#532): listed with a trash
// each, and added by their columns. They are the third argument of the table in the code.

type Kind = "unique" | "index";

export function TableIndexes({
  indexes,
  columns,
  disabled,
  onAdd,
  onRemove,
}: {
  indexes: readonly TableIndex[];
  columns: readonly TableColumn[];
  disabled: boolean;
  onAdd: (index: {
    kind: Kind;
    columns: string[];
    ignoreCase?: boolean;
  }) => Promise<string | undefined>;
  onRemove: (index: TableIndex) => Promise<string | undefined>;
}) {
  const { t } = useTranslation(["fields", "common"]);
  const canWrite = useCanWrite();
  const titleId = useId();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Kind>("unique");
  const [chosen, setChosen] = useState<string[]>([]);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [error, setError] = useState<string>();
  // Offered for a uniqueness over at least one text column.
  const offered =
    kind === "unique" &&
    columns.some((column) => chosen.includes(column.name) && canIgnoreCase(column));
  const submit = async () => {
    const why = await onAdd({
      kind,
      columns: chosen,
      ...(offered && ignoreCase ? { ignoreCase: true } : {}),
    });
    setError(why);
    if (why === undefined) {
      setAdding(false);
      setChosen([]);
      setIgnoreCase(false);
    }
  };
  // A reader reads the indexes there are: with none, nothing to say.
  if (!canWrite && indexes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <h3 id={titleId} className="text-xs font-medium text-muted-foreground">
        {t("indexes.title")}
      </h3>
      {indexes.length > 0 && (
        <ul aria-labelledby={titleId} className="flex flex-col gap-1">
          {indexes.map((index) => (
            <li
              key={index.at.from}
              className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-2 py-1 text-xs"
            >
              <span>
                {t(`indexes.${index.kind}`)}{" "}
                <span className="font-mono">{index.columns.join(", ")}</span>
                {index.ignoreCase && (
                  <span className="text-muted-foreground"> · {t("indexes.ignoresCase")}</span>
                )}
              </span>
              <WritersOnly>
                <RemoveButton
                  type="button"
                  label={t("indexes.remove", { columns: index.columns.join(", ") })}
                  disabled={disabled}
                  onClick={() => void onRemove(index).then(setError)}
                />
              </WritersOnly>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
          <Select
            aria-label={t("indexes.kind")}
            value={kind}
            onChange={(event) => setKind(event.target.value as Kind)}
          >
            <option value="unique">{t("indexes.unique")}</option>
            <option value="index">{t("indexes.index")}</option>
          </Select>
          {/* The order of the columns is the order of the index: the chips move. */}
          <MultiCombobox
            mono
            orderable
            aria-label={t("indexes.columns")}
            placeholder={t("indexes.columnsPlaceholder")}
            options={columns.map((column) => ({ value: column.name }))}
            value={chosen}
            onValueChange={setChosen}
          />
          <p className="text-xs text-muted-foreground">{t("indexes.columnsHint")}</p>
          {offered && (
            <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={ignoreCase}
                onChange={(event) => setIgnoreCase(event.target.checked)}
              />
              {t("constraints.ignoreCase")}
            </label>
          )}
          <div className="flex justify-end gap-2">
            <RemoveButton
              type="button"
              label={t("indexes.discard")}
              onClick={() => setAdding(false)}
            />
            <Button
              type="button"
              size="sm"
              disabled={disabled || chosen.length === 0}
              onClick={() => void submit()}
            >
              {t("indexes.addThis")}
            </Button>
          </div>
        </fieldset>
      ) : canWrite ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled}
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden /> {t("indexes.add")}
        </Button>
      ) : null}
      <FormError message={error} size="xs" />
    </div>
  );
}
