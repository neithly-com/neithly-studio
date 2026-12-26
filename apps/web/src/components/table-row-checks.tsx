import type { TableColumn } from "@repo/element-index";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormError } from "#src/components/form";
import { ExpressionField } from "#src/components/organigram/expression-field";
import { Button } from "#src/components/ui/button";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { completeValue } from "#src/components/value-completion";

// A constraint over the whole row (#535): a name, and an expression over `value`
// (`value.maximum >= value.minimum`) that the form writes as the `check` of the table. The field
// proposes the columns after `value.`; no TypeScript is asked, the columns are all there is.

export function TableRowChecks({
  columns,
  disabled,
  onAdd,
}: {
  columns: readonly TableColumn[];
  disabled: boolean;
  onAdd: (check: { name: string; expression: string }) => Promise<string | undefined>;
}) {
  const { t } = useTranslation(["fields", "common"]);
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [expression, setExpression] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    const why = await onAdd({ name: name.trim(), expression: expression.trim() });
    setError(why);
    if (why === undefined) {
      setAdding(false);
      setName("");
      setExpression("");
    }
  };
  if (!adding) {
    return (
      <div className="flex flex-col gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled}
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden /> {t("rowCheck.add")}
        </Button>
        <FormError message={error} size="xs" />
      </div>
    );
  }
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
      <legend className="px-1 text-xs font-medium text-muted-foreground">
        {t("rowCheck.title")}
      </legend>
      <label htmlFor={`${id}-name`} className="text-xs text-muted-foreground">
        {t("rowCheck.name")}
      </label>
      <Input
        id={`${id}-name`}
        value={name}
        className="font-mono"
        onChange={(event) => setName(event.target.value)}
      />
      <label htmlFor={`${id}-expression`} className="text-xs text-muted-foreground">
        {t("rowCheck.expression")}
      </label>
      <ExpressionField
        id={`${id}-expression`}
        label={t("rowCheck.expression")}
        value={expression}
        complete={completeValue(columns.map((column) => column.name))}
        placeholder="value.maximum >= value.minimum"
        onValue={setExpression}
        onBlur={() => undefined}
        onKeyDown={() => undefined}
      />
      <p className="text-xs text-muted-foreground">{t("rowCheck.hint")}</p>
      <FormError message={error} size="xs" />
      <div className="flex justify-end gap-2">
        <RemoveButton
          type="button"
          label={t("rowCheck.discard")}
          onClick={() => setAdding(false)}
        />
        <Button
          type="button"
          size="sm"
          disabled={disabled || name.trim() === "" || expression.trim() === ""}
          onClick={() => void submit()}
        >
          {t("rowCheck.addThis")}
        </Button>
      </div>
    </fieldset>
  );
}
