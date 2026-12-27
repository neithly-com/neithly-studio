import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useListEnvironmentRows, useListProjects } from "#src/api/generated/api";
import type { Where } from "#src/components/extension-screens/document-field";
import { useResolvedRows } from "#src/components/extension-screens/picked-rows";
import { usePicked } from "#src/components/extension-screens/screen-picked";
import { FormError } from "#src/components/form";
import { Combobox } from "#src/components/ui/combobox";
import { retryUnlessEnvironment } from "#src/lib/runs/runs";
import { useDebounced } from "#src/lib/ui/debounced";

/** How many rows the list shows: enough to choose, the rest by typing. */
const LISTED = 20;
/** How long typing rests before the rows are asked again. */
const REST_MS = 200;

const text = (value: unknown) =>
  value === null || value === undefined
    ? ""
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value as string | number | bigint | boolean);

/**
 * A row of a table of the app, chosen with a search (a person among its users): the rows of the
 * Dev environment, asked as the database pages ask them, so it needs the same right and a column
 * that is secret or private cannot name the rows or be searched (the tool refuses it). It gives its
 * value to `usePicked(name)`, never to a document.
 */
export function PickerView({
  component,
  where,
}: {
  component: Extract<ExtensionScreenComponent, { type: "picker" }>;
  where: Where;
}) {
  const { t, i18n } = useTranslation("screens");
  const [value, setValue] = usePicked(component.name);
  const [typed, setTyped] = useState("");
  const asked = useDebounced(typed.trim(), REST_MS);
  const resolved = useResolvedRows(component.rows, where);
  const { table = "", label = "", value: key = "" } = resolved ?? {};
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (one) => one.id === where.projectId || one.slug === where.projectId,
  );
  const dev = project?.environments.find((environment) => environment.slug === "dev")?.id;
  const options = { placeholderData: keepPreviousData, retry: retryUnlessEnvironment };
  const found = useListEnvironmentRows(
    project?.id ?? where.projectId,
    dev ?? "",
    table,
    {
      limit: LISTED,
      sort: label,
      // The tool gives these two columns and no other: a picker does not carry the rest.
      columns: `${key},${label}`,
      ...(asked !== "" && {
        filter: JSON.stringify([{ column: label, op: "contains", value: asked }]),
      }),
    },
    { query: { ...options, enabled: dev !== undefined && resolved !== undefined } },
  );
  // The row of the value, named even when the list does not hold it (a reload, a link).
  const named = useListEnvironmentRows(
    project?.id ?? where.projectId,
    dev ?? "",
    table,
    {
      limit: 1,
      columns: `${key},${label}`,
      filter: JSON.stringify([{ column: key, op: "eq", value }]),
    },
    {
      query: {
        retry: retryUnlessEnvironment,
        enabled: dev !== undefined && resolved !== undefined && value !== "",
      },
    },
  );
  const rows = found.data?.rows ?? [];
  const choices = new Map<string, string>();
  for (const row of [...(named.data?.rows ?? []), ...rows]) {
    const id = text(row[key]);
    if (id !== "") choices.set(id, text(row[label]) || id);
  }
  // A person whose row is gone (a link kept, a user deleted) stays chosen, said by its value.
  if (value !== "" && !choices.has(value) && !named.isPending && !named.isFetching) {
    choices.set(value, value);
  }
  const name = sayIn(i18n.language, component.label, where.messages);
  return (
    <div className="flex w-full max-w-sm flex-col gap-1 text-sm">
      <span className="text-muted-foreground">{name}</span>
      <Combobox
        aria-label={name}
        searchLabel={name}
        options={[...choices].map(([id, title]) => ({ value: id, label: title }))}
        value={value}
        onValueChange={setValue}
        onSearch={setTyped}
        placeholder={
          component.placeholder
            ? sayIn(i18n.language, component.placeholder, where.messages)
            : t("picker.placeholder")
        }
      />
      {found.isError && <FormError message={t("picker.failed")} size="xs" />}
    </div>
  );
}
