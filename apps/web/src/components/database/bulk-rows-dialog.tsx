import { Dialog } from "@base-ui/react/dialog";
import { Upload } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation, Trans } from "react-i18next";

import type { AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import { readBulkRows, ROWS_PER_REQUEST, rowsLeft } from "#src/components/database/bulk-rows";
import { sqlToCsv } from "#src/components/database/import-sql";
import { RELATIONS_REVISION } from "#src/components/database/relations";
import { FormError } from "#src/components/form";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Textarea } from "#src/components/ui/textarea";
import { useHoldUnload } from "#src/lib/editor/hold-unload";
import { cn } from "#src/lib/utils";

/** The rows the preview shows; the others are counted. */
const PREVIEWED = 10;

/** A value of the preview, as the grid says it. */
function said(value: unknown) {
  if (value === undefined) return "";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value as number | boolean);
}

/**
 * The « Importer » of a table at once (gardening test of 2026-12-13, J11): a list in JSON,
 * or rows copied from a spreadsheet or a CSV, read as they are pasted and shown before anything
 * is sent; then sent together, all added or none (revision 15). More than 100 go by the hundred
 * (K18), in their order, until one is refused: those in leave the field, which keeps the others.
 */
export function BulkRowsDialog({
  table,
  revision,
  open,
  onOpenChange,
  onAdd,
  onAdded,
}: {
  table: AdminTablesTablesItem;
  /** The revision of the admin API: before 15 it adds a row at a time. */
  revision: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Adds 100 rows at most, after `before` others of the same paste: settles once they are added,
   * or rejects with what to say.
   */
  onAdd: (rows: Record<string, unknown>[], before: number) => Promise<void>;
  /** Called once none is sent any more, with how many were added. */
  onAdded: (added: number) => void;
}) {
  const { t } = useTranslation(["database", "common"]);
  const id = useId();
  const [text, setText] = useState("");
  /** The rows being sent: how many, and how many are in already. */
  const [sending, setSending] = useState<{ total: number; added: number }>();
  /** Asked to stop once the rows on their way are in. */
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  const [failure, setFailure] = useState<string>();
  const chooser = useRef<HTMLInputElement>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setText("");
      setFailure(undefined);
    }
  }
  const reading = useMemo(() => readBulkRows(text, table), [text, table]);
  const ready = reading !== undefined && !("error" in reading) ? reading : undefined;
  // Said from the preview: sent, the project would refuse it, maybe after other batches are in.
  const invalid = ready?.invalid?.[0];
  const wrong = useMemo(
    () => new Set(ready?.invalid?.map(({ row, column }) => `${row} ${column}`)),
    [ready],
  );
  const wrongRows = useMemo(() => new Set(ready?.invalid?.map(({ row }) => row)), [ready]);
  const able = revision >= RELATIONS_REVISION;
  const byPackets = sending !== undefined && sending.total > ROWS_PER_REQUEST;
  // Left halfway, the first rows would be in and nobody would know how many.
  useHoldUnload(byPackets);
  // The table gone with its page, its next rows are not sent.
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  /** A file in the field: its text, or the CSV of the inserts of a SQL file. */
  const fromFile = async (file: File) => {
    setFailure(undefined);
    if (/\.xlsx?$/i.test(file.name)) {
      setFailure(t("bulk.sheet"));
      return;
    }
    const read = await file.text();
    if (/\.sql$/i.test(file.name)) {
      const csv = sqlToCsv(read, table.name);
      if ("error" in csv) setFailure(csv.error);
      else setText(csv.csv);
      return;
    }
    setText(read);
  };

  const add = async () => {
    if (!ready) return;
    const { rows } = ready;
    stop.current = false;
    setStopping(false);
    setFailure(undefined);
    let added = 0;
    let said: string | undefined;
    while (added < rows.length && !stop.current) {
      setSending({ total: rows.length, added });
      const packet = rows.slice(added, added + ROWS_PER_REQUEST);
      try {
        await onAdd(packet, added);
      } catch (error) {
        said = error instanceof Error ? error.message : String(error);
        break;
      }
      added += packet.length;
    }
    setSending(undefined);
    onAdded(added);
    if (added === rows.length) {
      onOpenChange(false);
      return;
    }
    const left = rows.length - added;
    said ??= t("bulk.left", { count: left });
    if (added > 0) {
      setText(rowsLeft(text, added));
      said = `${t("bulk.partly", { count: added })} ${said}`;
    }
    setFailure(said);
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (sending === undefined) onOpenChange(next);
      }}
      className="flex max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),48rem)] flex-col gap-3 overflow-y-auto p-5"
    >
      <Dialog.Title className="text-base font-semibold">
        <Trans
          t={t}
          i18nKey="bulk.title"
          values={{ table: table.name }}
          components={{ code: <span className="font-mono" /> }}
        />
      </Dialog.Title>
      {able ? (
        <>
          <Dialog.Description className="text-sm text-muted-foreground">
            {t("bulk.hint", { packet: ROWS_PER_REQUEST })}
          </Dialog.Description>
          <div>
            <input
              ref={chooser}
              type="file"
              accept=".csv,.tsv,.txt,.json,.sql,.xlsx,.xls"
              aria-label={t("bulk.file")}
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void fromFile(file);
              }}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={sending !== undefined}
              onClick={() => chooser.current?.click()}
            >
              <Upload aria-hidden /> {t("bulk.file")}
            </Button>
          </div>
          <label htmlFor={id} className="sr-only">
            {t("bulk.field")}
          </label>
          <Textarea
            id={id}
            value={text}
            rows={8}
            spellCheck={false}
            disabled={sending !== undefined}
            aria-invalid={(reading !== undefined && "error" in reading) || invalid !== undefined}
            aria-describedby={`${id}-read`}
            placeholder={`${table.columns.map((column) => column.name).join("\t")}\n…`}
            onChange={(event) => {
              setText(event.target.value);
              setFailure(undefined);
            }}
            className="font-mono text-xs md:text-xs"
          />
          <p
            id={`${id}-read`}
            aria-live="polite"
            className={cn(
              "text-sm",
              (reading !== undefined && "error" in reading) || (invalid && !byPackets)
                ? "text-destructive"
                : "text-muted-foreground",
            )}
          >
            {byPackets ? (
              t("bulk.progress", { count: sending.added, total: sending.total })
            ) : invalid ? (
              <Trans
                t={t}
                i18nKey={invalid.kind === "integer" ? "bulk.notWhole" : "bulk.notNumber"}
                values={invalid}
                components={{ code: <span className="font-mono" /> }}
              />
            ) : reading === undefined ? (
              t("bulk.nothing")
            ) : "error" in reading ? (
              reading.error
            ) : (
              t("bulk.read", {
                count: reading.rows.length,
                format: reading.format === "json" ? "JSON" : "CSV",
              })
            )}
          </p>
          {ready?.converted && (
            <p className="text-sm text-muted-foreground">
              <Trans
                t={t}
                i18nKey="bulk.converted"
                values={{
                  count: ready.converted.count,
                  from: ready.converted.from,
                  to: ready.converted.to,
                }}
                components={{ code: <span className="font-mono" /> }}
              />
            </p>
          )}
          {ready && (
            <div className="flex min-w-0 flex-col gap-1">
              <TableFrame
                label={t("bulk.preview")}
                room="content"
                firstWidth="3.5rem"
                minWidth={`calc(3.5rem + ${ready.columns.length * 8}rem)`}
              >
                <thead>
                  <tr>
                    <HeadCell frozen className="text-xs font-medium">
                      {t("bulk.number")}
                    </HeadCell>
                    {ready.columns.map((column) => (
                      <HeadCell
                        key={column}
                        width="8rem"
                        title={column}
                        className="font-mono text-xs font-medium text-foreground"
                      >
                        {column}
                      </HeadCell>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ready.rows.slice(0, PREVIEWED).map((row, index) => (
                    // oxlint-disable-next-line react/no-array-index-key -- a row pasted has no key yet
                    <tr key={index}>
                      <RowHead
                        className={cn(
                          "text-xs text-muted-foreground",
                          wrongRows.has(index + 1) && "text-destructive",
                        )}
                      >
                        {index + 1}
                      </RowHead>
                      {ready.columns.map((column) => (
                        <Cell
                          key={column}
                          cut={column in row ? said(row[column]) : undefined}
                          data-invalid={wrong.has(`${index + 1} ${column}`) || undefined}
                          className="px-3 py-1 font-mono text-xs [--cut:12rem] data-invalid:bg-destructive/15 data-invalid:text-destructive data-invalid:ring-1 data-invalid:ring-destructive data-invalid:ring-inset"
                        >
                          {column in row ? (
                            said(row[column])
                          ) : (
                            <span className="font-sans text-muted-foreground italic">
                              {t("bulk.default")}
                            </span>
                          )}
                        </Cell>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </TableFrame>
              {ready.rows.length > PREVIEWED && (
                <p className="text-xs text-muted-foreground">
                  {t("bulk.more", { count: ready.rows.length - PREVIEWED })}
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <Dialog.Description className="text-sm">
          {t("bulk.outdated", { revision, needed: RELATIONS_REVISION })}
        </Dialog.Description>
      )}
      {failure !== undefined && <FormError message={failure} />}
      <DialogActions className="max-[30rem]:flex-col-reverse max-[30rem]:items-stretch">
        {byPackets ? (
          <Button
            variant="ghost"
            disabled={stopping}
            onClick={() => {
              stop.current = true;
              setStopping(true);
            }}
          >
            {stopping ? t("bulk.stopping") : t("bulk.stop")}
          </Button>
        ) : (
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending !== undefined}>
            {able ? t("common:actions.cancel") : t("common:actions.close")}
          </Dialog.Close>
        )}
        {able && (
          <Button
            disabled={!ready || invalid !== undefined || sending !== undefined}
            onClick={() => void add()}
          >
            <Upload aria-hidden />{" "}
            {sending
              ? t("bulk.adding")
              : ready
                ? t("bulk.add", { count: ready.rows.length })
                : t("bulk.addRows")}
          </Button>
        )}
      </DialogActions>
    </DialogShell>
  );
}
