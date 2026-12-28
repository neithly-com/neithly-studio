import { useTranslation } from "react-i18next";

import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Tooltip } from "#src/components/ui/tooltip";
import { TypeBadge } from "#src/components/ui/type-badge";
import type { SchemaField } from "#src/lib/data/json-schema";

/**
 * The widths of the three columns of the tables of a route (its parameters, its body, a response),
 * one set for all of them: left to their content, each table sized its columns to its own rows, and
 * the same column was as wide as its neighbours' were not (#2398). The notes take the room left.
 */
export const FIELD_COLUMNS = { first: "11rem", type: "9rem", notes: "16rem" } as const;

/** The fields of a body or a response, in a table of the common base: it scrolls inside its frame. */
export function Fields({ fields, label }: { fields: SchemaField[]; label: string }) {
  const { t } = useTranslation("routes");
  return (
    <TableFrame label={label} room="content" firstWidth={FIELD_COLUMNS.first}>
      <thead>
        <tr>
          <HeadCell frozen>{t("fields.field")}</HeadCell>
          <HeadCell width={FIELD_COLUMNS.type}>{t("fields.type")}</HeadCell>
          <HeadCell width={FIELD_COLUMNS.notes}>{t("fields.notes")}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {fields.map((field) => (
          <tr key={field.path}>
            <RowHead className="font-mono text-xs">
              {field.path}
              {field.required && (
                <Tooltip content={t("fields.required")}>
                  <span className="ml-1 font-sans text-destructive">
                    *<span className="sr-only"> {t("fields.requiredAside")}</span>
                  </span>
                </Tooltip>
              )}
            </RowHead>
            <Cell className="text-xs whitespace-nowrap">
              <TypeBadge type={field.type} />
            </Cell>
            <Cell className="align-top text-xs text-muted-foreground">
              {[field.description, ...field.rules].filter(Boolean).join(" · ") || "—"}
            </Cell>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  );
}
