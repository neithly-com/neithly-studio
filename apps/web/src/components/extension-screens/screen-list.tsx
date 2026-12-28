import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  DocumentField,
  generated,
  useExtensionDocument,
  type Where,
} from "#src/components/extension-screens/document-field";
import { Cell, HeadCell } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Button } from "#src/components/ui/button";
import { FieldError } from "#src/components/ui/field";
import { IconButton } from "#src/components/ui/icon-button";
import { readAt } from "#src/lib/extension-screens";
import { useCanWrite } from "#src/lib/rights";

type ListComponent = Extract<ExtensionScreenComponent, { type: "list" }>;

/**
 * Rows of an array of a document: one row per element, its fields reading and writing inside the
 * row, with an add and a remove when the screen asks. Every change is the whole document, saved as
 * a draft like a field.
 */
export function ListView({ component, where }: { component: ListComponent; where: Where }) {
  const { t, i18n } = useTranslation("screens");
  const canWrite = useCanWrite();
  const { available, document, save } = useExtensionDocument(where, component.document);
  if (!available) return null;
  const read = document.data ? readAt(document.data.value, component.path) : undefined;
  const rows = Array.isArray(read) ? read.slice(0, component.maxItems) : [];
  const table = component.layout === "table";
  const fieldsOf = (index: number) =>
    component.item.map((field) => (
      <DocumentField
        key={field.path}
        where={where}
        bare={table}
        component={{
          ...field,
          document: component.document,
          path: `${component.path}.${index}.${field.path}`,
        }}
      />
    ));
  const removeOf = (index: number) =>
    component.removable && (
      <IconButton
        label={t("list.remove")}
        className="text-status-failed"
        disabled={!canWrite}
        onClick={() =>
          void save(
            component.path,
            rows.filter((_, other) => other !== index),
          )
        }
      >
        <Trash2 aria-hidden />
      </IconButton>
    );
  const add = component.add && (
    <Button
      className="w-fit"
      variant="outline"
      size="sm"
      // Added to a list that was not read, a row would be saved as the whole list.
      disabled={
        !canWrite ||
        rows.length >= component.maxItems ||
        (document.isError && document.data === undefined)
      }
      onClick={() => void save(component.path, [...rows, generated(component.add?.default)])}
    >
      {sayIn(i18n.language, component.add.label, where.messages)}
    </Button>
  );
  const above = component.add?.position === "top";
  return (
    <div className="flex flex-col gap-2">
      {document.isError && <FieldError>{t("field.loadFailed")}</FieldError>}
      {above && add && <div className="flex justify-end">{add}</div>}
      {table ? (
        // No cell is frozen: the fields are the whole row, as before; the frame scrolls on a phone.
        <TableFrame label={t("list.rows")} room="content" firstWidth="11rem">
          <thead>
            <tr>
              {component.item.map((field) => (
                <HeadCell key={field.path}>
                  {sayIn(i18n.language, field.label, where.messages)}
                </HeadCell>
              ))}
              {component.removable && (
                <HeadCell width="2.5rem">
                  <span className="sr-only">{t("list.remove")}</span>
                </HeadCell>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((_row, index) => (
              // The index is the identity of a row of a document that has none of its own.
              // eslint-disable-next-line react/no-array-index-key
              <tr key={index}>
                {fieldsOf(index).map((field) => (
                  <Cell key={field.key}>{field}</Cell>
                ))}
                {component.removable && <Cell>{removeOf(index)}</Cell>}
              </tr>
            ))}
          </tbody>
        </TableFrame>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {rows.map((_row, index) => (
            // The index is the identity of a row of a document that has none of its own.
            // eslint-disable-next-line react/no-array-index-key
            <li key={index} className="flex items-center justify-between gap-4 px-3 py-2">
              <div className="flex flex-1 flex-wrap items-center gap-4">{fieldsOf(index)}</div>
              {removeOf(index)}
            </li>
          ))}
        </ul>
      )}
      {!above && add}
    </div>
  );
}
