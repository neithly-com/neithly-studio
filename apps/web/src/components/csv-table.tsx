import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { parseCsv } from "#src/lib/data/csv";

/**
 * The rows a table draws at most: a seed file of thousands of rows stays a page that scrolls, not
 * one that freezes. The source shows them all.
 */
const SHOWN_ROWS = 1000;

/** The least width of a column, in rem: 30 columns scroll inside the frame rather than squeeze. */
const COLUMN = 10;

/**
 * A CSV file as a table (V3-fichier-ordinaire): its first row names the columns, each other row a
 * line, its number muted and frozen at the left (a long value is cut, whole in its `title`). Read
 * only: the file is written in its source.
 */
export function CsvTable({ text, name }: { text: string; name: string }) {
  const { t } = useTranslation("editor");
  const rows = useMemo(() => parseCsv(text), [text]);
  const [header = [], ...lines] = rows;
  if (rows.length === 0) {
    return <p className="p-6 text-sm text-muted-foreground">{t("csv.empty")}</p>;
  }
  // A row longer than the first gets columns with no name, rather than cells cut off.
  const width = Math.max(header.length, ...lines.slice(0, SHOWN_ROWS).map((line) => line.length));
  const columns = Array.from({ length: width }, (_, index) => header[index] ?? "");
  return (
    <div className="flex flex-col gap-2 p-4">
      <TableFrame
        label={t("csv.rowsOf", { name })}
        room="window"
        firstWidth="4rem"
        minWidth={`calc(4rem + ${columns.length * COLUMN}rem)`}
      >
        <thead>
          <tr>
            <HeadCell frozen className="text-right font-sans text-xs font-medium">
              {t("csv.row")}
            </HeadCell>
            {columns.map((column, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- two columns may share a name
              <HeadCell
                key={index}
                width={`${COLUMN}rem`}
                title={column}
                className="font-mono text-xs"
              >
                {column}
              </HeadCell>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.slice(0, SHOWN_ROWS).map((line, row) => (
            // oxlint-disable-next-line react/no-array-index-key -- a row has no key but its place
            <tr key={row}>
              <RowHead className="text-right text-xs text-muted-foreground tabular-nums">
                {row + 1}
              </RowHead>
              {columns.map((_, index) => (
                // oxlint-disable-next-line react/no-array-index-key -- a cell is its column
                <Cell
                  key={index}
                  cut={line[index] ?? ""}
                  className="py-1.5 align-top font-mono text-xs"
                >
                  {line[index] ?? ""}
                </Cell>
              ))}
            </tr>
          ))}
        </tbody>
      </TableFrame>
      {lines.length > SHOWN_ROWS && (
        <p className="text-xs text-muted-foreground">
          {t("csv.first", { count: SHOWN_ROWS, total: lines.length })}
        </p>
      )}
    </div>
  );
}
