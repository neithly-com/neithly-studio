import { type IndexedTable, tableReferenceOf } from "@repo/element-index";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { IndexWithDrafts } from "#src/components/index-with-drafts";
import type { useVisualEdits } from "#src/components/organigram/use-visual-edits";
import { keyOffset, TableForm, type TableFormEdits } from "#src/components/table-form";
import { useTableTyping } from "#src/components/table-types/use-table-typing";
import type { useCodeCommands } from "#src/components/use-code-commands";
import { WritersOnly } from "#src/components/writers-only";
import { movedKey } from "#src/lib/key-places";

type Edit = ReturnType<typeof useVisualEdits>["edit"];
type Refused = Promise<string | undefined>;

/** The tables of a file, each as a form, in the pane that shows the file. */
export function TableForms({
  projectId,
  branch,
  path,
  text,
  tables,
  index,
  edit: editNow,
  turn,
  commands,
  typeScript,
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
  edit: Edit;
  /**
   * Runs a write after those under way, once the form shows what they left: the file as it is
   * then, and how to edit it, are asked by `now`.
   */
  turn: (run: (now: () => { edit: Edit; shown: string | undefined }) => Refused) => Refused;
  commands: Pick<ReturnType<typeof useCodeCommands>, "renameAt" | "say">;
  /** Whether TypeScript answers: it renames the code that reads a column. */
  typeScript: boolean;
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
  // A column of a table of the file added, made optional, taken off, or renamed by TypeScript at
  // its name, which renames the code that reads it too.
  const edits: TableFormEdits = {
    // A column added waits for the renames under way, as a field does (G18): written meanwhile, it
    // was refused ("The code is still changing").
    edit: (edit) => (edit.kind === "column-add" ? turn((now) => now().edit(edit)) : editNow(edit)),
    rename: (column, next) => {
      const key = keyOffset(text, column.name, column.at.from);
      if (key === undefined) return Promise.resolve(t("file.columnInCode"));
      return turn(async (now) => {
        const { shown } = now();
        // Its key again, by its rank among those of its name, in the file the others left.
        const from =
          shown === undefined || shown === text ? key : movedKey(text, shown, column.name, key);
        if (from === undefined) return t("code.typedMeanwhile", { name: column.name });
        const at = from + (column.at.from - key);
        // TypeScript does not answer or does not link the name (the branch is not installed, or it
        // is not responding): the name changes in this file, as a field's does, rather than going
        // back to the old one.
        const inFileOnly = async () => {
          const refused = await now().edit({ kind: "column-name", at, name: next });
          if (refused === undefined) {
            commands.say(t("code.fieldNotFollowed", { name: column.name, next }));
          }
          return refused;
        };
        return typeScript ? commands.renameAt(from, column.name, next, inFileOnly) : inFileOnly();
      });
    },
  };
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
