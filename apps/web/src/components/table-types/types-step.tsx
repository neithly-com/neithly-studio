import { isSqlName, USERS_TYPE } from "@repo/element-index";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useServerMessages } from "#src/components/extensions/server-messages";
import { Loading, LoadError } from "#src/components/load-state";
import { MatchTable } from "#src/components/table-types/match-table";
import { needLabel, type NamedType, typeLabel } from "#src/components/table-types/table-types";
import { TypeTag } from "#src/components/table-types/type-tag";
import type { AskedType, useAskedTypes } from "#src/components/table-types/use-asked-types";
import { Combobox } from "#src/components/ui/combobox";
import { FieldError } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";

/** No name of a table: what stands for a new one in the list. */
const NEW = "+";

/** The step of the window that adds an extension where it is given the tables it works on. */
export function TypesStep({
  asked,
  disabled,
}: {
  asked: ReturnType<typeof useAskedTypes>;
  disabled: boolean;
}) {
  const { t } = useTranslation("tableTypes");
  const { refusal } = useServerMessages();
  if (!asked.ready) {
    return asked.failed ? (
      <LoadError onRetry={asked.retry}>{refusal(asked.error, "") ?? t("unread")}</LoadError>
    ) : (
      <Loading>{t("reading")}</Loading>
    );
  }
  return asked.types.map((each) => (
    <TypeBlock
      key={each.type.type}
      each={each}
      asked={asked}
      // One type is what the step is called: it needs no title of its own.
      titled={asked.types.length > 1}
      disabled={disabled}
    />
  ));
}

function TypeBlock({
  each,
  asked,
  titled,
  disabled,
}: {
  each: AskedType;
  asked: ReturnType<typeof useAskedTypes>;
  titled: boolean;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation("tableTypes");
  const id = useId();
  const { type, matching, typed, table, nameTaken } = each;
  const label = useStepLabel([type]);
  // Two extensions may bring a type of the same name: the title then says whose it is.
  const twin = asked.types.some(
    (other) => other.type.type !== type.type && typeLabel(other.type) === typeLabel(type),
  );
  const title =
    twin && type.extension
      ? t("step.oneFrom", { type: typeLabel(type), extension: type.extension.name })
      : label;
  return (
    <section aria-label={title} className="flex flex-col gap-3 text-sm">
      {titled && !typed && <h3 className="font-medium">{title}</h3>}
      {typed ? (
        <p className="flex items-center gap-2">
          <code className="font-mono">{typed.table}</code> <TypeTag type={type} />
        </p>
      ) : (
        <Combobox
          aria-label={title}
          placeholder={
            type.type === USERS_TYPE ? t("pickUsers") : t("pickOne", { type: typeLabel(type) })
          }
          mono={matching !== undefined && !matching.created}
          wrapperClassName="w-full"
          disabled={disabled}
          value={matching === undefined ? "" : matching.created ? NEW : matching.table}
          options={[
            ...asked.tables.flatMap(({ name }) => {
              if (name === undefined) return [];
              const other = asked.taken.get(name);
              return [
                {
                  value: name,
                  group: t("projectTables"),
                  ...(other ? { hint: typeLabel(other), disabled: true } : {}),
                },
              ];
            }),
            { value: NEW, label: t("createTable"), group: t("new") },
          ]}
          onValueChange={(name) => asked.pick(each, name === NEW ? undefined : name)}
        />
      )}
      {!matching && type.extension && (
        <p className="text-xs text-muted-foreground">
          {t("noTableHint", {
            type: typeLabel(type).toLocaleLowerCase(i18n.language),
            create: t("createTable"),
            extension: type.extension.name,
            columns: new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(
              each.lines.map(({ need }) => t("quoted", { text: needLabel(need) })),
            ),
          })}
        </p>
      )}
      {!type.unique && !matching && (
        <p className="text-xs text-muted-foreground">{t("optionalType")}</p>
      )}
      {matching?.created && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor={id}>{t("tableName")}</label>
            <Input
              id={id}
              className="w-64 font-mono"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={nameTaken || !isSqlName(matching.table)}
              disabled={disabled}
              value={matching.table}
              onChange={(event) =>
                asked.choose(type.type, { ...matching, table: event.target.value.trim() })
              }
            />
          </div>
          {(nameTaken || !isSqlName(matching.table)) && (
            <FieldError>
              {nameTaken ? t("nameTaken", { table: matching.table }) : t("badName")}
            </FieldError>
          )}
        </div>
      )}
      {matching && (each.lines.length > 0 || !typed) && (
        <MatchTable
          place={typed ? "known" : "step"}
          type={type}
          types={asked.types.map((other) => other.type)}
          lines={each.lines}
          table={table}
          typed={typed}
          matching={matching}
          targetOf={each.targetOf}
          disabled={disabled}
          onChange={(next) => asked.choose(type.type, next)}
        />
      )}
    </section>
  );
}

/** What the step is called: by the type it asks a table for, when there is only one. */
export function useStepLabel(types: readonly Pick<NamedType, "type" | "label" | "labels">[]) {
  const { t } = useTranslation("tableTypes");
  const [only] = types;
  if (only === undefined || types.length > 1) return t("step.many");
  return only.type === USERS_TYPE ? t("step.users") : t("step.one", { type: typeLabel(only) });
}
