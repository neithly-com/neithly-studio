import type { useVisualEdits } from "#src/components/organigram/use-visual-edits";
import type { TableFormEdits } from "#src/components/table-form";
import { keyOffset } from "#src/components/table-form";
import type { useCodeCommands } from "#src/components/use-code-commands";
import { movedKey } from "#src/lib/key-places";

type Visual = ReturnType<typeof useVisualEdits>;
type Commands = ReturnType<typeof useCodeCommands>;

/** What the pane gives the table form to write with. */
interface TableEditsOf {
  /** The words it says, from the pane: its texts are keys of its own namespaces. */
  words: {
    columnInCode: string;
    typedMeanwhile: (name: string) => string;
    notFollowed: (name: string, next: string) => string;
  };
  /** One write of a field or a column at a time, in the order asked (G18). */
  inTurn: <T>(run: () => Promise<T>) => Promise<T>;
  /** Waits until the editor shows the text the pane has. */
  shownSettled: () => Promise<void>;
  /** The latest edit, read when it runs, not when the form was drawn. */
  fieldEdit: Visual["edit"];
  /** The text the editor is meant to show now. */
  shown: () => string | undefined;
  visual: Visual;
  commands: Commands;
  /** The text of the file the form was read from. */
  text: string;
  /** TypeScript answers: a rename can go through it. */
  languageReady: boolean;
}

/**
 * What the form of a table writes: a column added, made optional, taken off, or renamed by
 * TypeScript at its name, which renames the code that reads it too.
 */
export function tableEditsOf({
  words,
  inTurn,
  shownSettled,
  fieldEdit,
  shown,
  visual,
  commands,
  text,
  languageReady,
}: TableEditsOf): TableFormEdits {
  return {
    // A column added waits for the renames under way, as a field does (G18): written meanwhile, it
    // was refused ("The code is still changing").
    edit: (edit) =>
      edit.kind === "column-add"
        ? inTurn(async () => {
            await shownSettled();
            return fieldEdit(edit);
          })
        : visual.edit(edit),
    rename: (column, next) => {
      const key = keyOffset(text, column.name, column.at.from);
      if (key === undefined) return Promise.resolve(words.columnInCode);
      return inTurn(async () => {
        await shownSettled();
        const now = shown();
        // Its key again, by its rank among those of its name, in the file the others left.
        const from =
          now === undefined || now === text ? key : movedKey(text, now, column.name, key);
        if (from === undefined) return words.typedMeanwhile(column.name);
        const at = from + (column.at.from - key);
        // TypeScript does not answer or does not link the name (the branch is not installed, or it
        // is not responding): the name changes in this file, as a field's does, rather than going
        // back to the old one.
        const inFileOnly = () =>
          fieldEdit({ kind: "column-name", at, name: next }).then((refused) => {
            if (refused === undefined) {
              commands.say(words.notFollowed(column.name, next));
            }
            return refused;
          });
        if (languageReady) {
          return commands.renameAt(from, column.name, next, inFileOnly);
        }
        return inFileOnly();
      });
    },
  };
}
