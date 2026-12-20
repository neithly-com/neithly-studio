import type { TableColumn, TableIndex } from "@repo/element-index";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Select } from "#src/components/ui/select";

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
  onAdd: (index: { kind: Kind; columns: string[] }) => Promise<string | undefined>;
  onRemove: (index: TableIndex) => Promise<string | undefined>;
}) {
  const { t } = useTranslation(["fields", "common"]);
  const titleId = useId();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Kind>("unique");
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const submit = async () => {
    const why = await onAdd({ kind, columns: chosen });
    setError(why);
    if (why === undefined) {
      setAdding(false);
      setChosen([]);
    }
  };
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
              </span>
              <RemoveButton
                type="button"
                label={t("indexes.remove", { columns: index.columns.join(", ") })}
                disabled={disabled}
                onClick={() => void onRemove(index).then(setError)}
              />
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
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {columns.map((column) => (
              <label key={column.name} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={chosen.includes(column.name)}
                  onChange={(event) =>
                    setChosen(
                      event.target.checked
                        ? [...chosen, column.name]
                        : chosen.filter((name) => name !== column.name),
                    )
                  }
                />
                <span className="font-mono">{column.name}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>
              {t("common:actions.cancel")}
            </Button>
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
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled}
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden /> {t("indexes.add")}
        </Button>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
