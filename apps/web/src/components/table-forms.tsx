import { type IndexedTable, tableReferenceOf } from "@repo/element-index";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { IndexWithDrafts } from "#src/components/index-with-drafts";
import { tableEditsOf, type WriteTools } from "#src/components/table-edits";
import { TableForm } from "#src/components/table-form";
import { useTableTyping } from "#src/components/table-types/use-table-typing";
import { WritersOnly } from "#src/components/writers-only";

/** The tables of a file, each as a form, in the pane that shows the file. */
export function TableForms({
  projectId,
  branch,
  path,
  text,
  tables,
  index,
  writes,
  locked,
  settle,
  onWritten,
}: {
  projectId: string;
  branch: string;
  path: string;
  /** The text the tables were read in. */
  text: string;
  tables: readonly IndexedTable[];
  index: IndexWithDrafts | undefined;
  writes: Omit<WriteTools, "words">;
  locked: boolean;
  /** Everything typed in the file is on the server. */
  settle: () => Promise<void>;
  /** The server wrote these files as drafts. */
  onWritten: (files: readonly string[]) => void;
}) {
  const { t } = useTranslation("editor");
  const typing = useTableTyping({ projectId, branch, index, locked, settle, onWritten });
  // The tables a column added here can point at: those of the other files of the branch, its
  // drafts read; one of this file would point at itself, which Drizzle types only by hand.
  const relationTargets = useMemo(
    () =>
      (index?.elements ?? [])
        .flatMap((element) =>
          element.kind === "table" && element.path !== path ? [tableReferenceOf(element)] : [],
        )
        .filter((reference) => reference !== undefined)
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    [index, path],
  );
  const edits = tableEditsOf({
    ...writes,
    words: {
      columnInCode: t("file.columnInCode"),
      typedMeanwhile: (name) => t("code.typedMeanwhile", { name }),
      notFollowed: (name, next) => t("code.fieldNotFollowed", { name, next }),
    },
    text,
  });
  return (
    <div className="min-h-0 flex-1 overflow-auto" data-scroll="">
      {/* Wider than a form of one column: the constraints and their buttons at the end of a row
          were out of sight, in a page with room for them. */}
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4">
        {tables.map((table, place) => (
          <TableForm
            key={table.declaredAs ?? place}
            table={table}
            place={place}
            tables={relationTargets}
            type={typing.section(table)}
            edits={typing.follow(table, edits)}
            locked={locked}
            oldVersionColumns={index?.oldVersionColumns}
          />
        ))}
        <WritersOnly>
          <p className="text-xs text-muted-foreground">{t("file.renameHint")}</p>
        </WritersOnly>
      </div>
    </div>
  );
}
