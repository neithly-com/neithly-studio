import { useState } from "react";
import { useTranslation } from "react-i18next";

import { MARKS, MARK_COLORS, type Where } from "#src/components/extension-screens/document-field";
import { FieldGrid } from "#src/components/extension-screens/field-grid";
import { HeatGrid } from "#src/components/extension-screens/heat-grid";
import { type TableComponent, useTableData } from "#src/components/extension-screens/table-data";
import { SearchField } from "#src/components/list-head";
import { UsedByLegend } from "#src/components/permission-uses/used-by";
import { cn } from "#src/lib/utils";

/**
 * A grid of fields, one cell per row and column (ADR 0090). Rows come from the tables of the
 * project or from an array of a document; columns are written in the screen, made one per element
 * of an array, or brought by other extensions through a slot: each cell reads and writes the data
 * of the extension that brought its column. With `heat`, a heat map (`HeatGrid`).
 */
export function TableView({ component, where }: { component: TableComponent; where: Where }) {
  const { t } = useTranslation("screens");
  const [search, setSearch] = useState("");
  const data = useTableData(component, where, search);
  return (
    <div className="flex flex-col gap-2">
      {[...new Set(data.unshared)].map((extension) => (
        <div
          key={extension}
          role="note"
          className="rounded-md border px-3 py-2 text-sm text-muted-foreground"
        >
          {t("table.notShared", { extension })}
        </div>
      ))}
      {component.search && (
        <div className="flex w-64">
          <SearchField label={t("table.search")} value={search} onChange={setSearch} />
        </div>
      )}
      {component.heat ? (
        <HeatGrid component={component} heat={component.heat} where={where} data={data} />
      ) : (
        <FieldGrid component={component} data={data} />
      )}
      {component.usedBy && <UsedByLegend />}
      {(component.legend || data.marks.length > 0) && (
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          {(component.legend ?? []).map((each, at) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={at}>{data.say(each.text)}</li>
          ))}
          {data.marks.map(([mark, label]) => (
            <li key={mark} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-1.5", MARK_COLORS[mark], MARKS[mark])} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
