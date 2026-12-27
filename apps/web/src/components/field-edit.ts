import { editWorkflow, keyBefore } from "@repo/element-index";

import type { EditField } from "#src/components/field-table";
import type { WriteTools } from "#src/components/table-edits";
import { isIdentifier } from "#src/lib/editor/code-locations";
import { movedKey } from "#src/lib/key-places";

interface FieldEditOf extends WriteTools {
  path: string;
  /** The text of the file the field table was read from. */
  text: string | undefined;
}

/**
 * What the field table writes: a name changed goes through TypeScript, which renames the code that
 * reads it too; any other gesture is written at once.
 */
export function fieldEditOf({
  path,
  text,
  words,
  inTurn,
  shownSettled,
  fieldEdit,
  shown,
  visual,
  commands,
  languageReady,
}: FieldEditOf): EditField {
  return (edit) => {
    const key =
      edit.kind === "field-name" && text !== undefined ? keyBefore(text, edit.at) : undefined;
    // A name written between quotes reads otherwise: the field alone is renamed.
    const renamed =
      edit.kind === "field-name" && text !== undefined && key && isIdentifier(edit.name)
        ? { edit, text, key }
        : undefined;
    // The other gestures write at once: a type chosen while a rename is under way is asked again
    // by the rename (see `typedMeanwhile`), which keeps the code and the form alike.
    if (!renamed) return visual.edit(edit);
    // What the field table refuses: a name another field has, a schema in code.
    const checked = editWorkflow(path, renamed.text, edit);
    if ("refused" in checked) return Promise.resolve(checked.refused);
    return inTurn(async () => {
      await shownSettled();
      const now = shown();
      const changed = now !== undefined && now !== renamed.text;
      // Its key again, by its rank among those of its name, in the file the others left.
      const from = changed
        ? movedKey(renamed.text, now, renamed.key.name, renamed.key.from)
        : renamed.key.from;
      if (from === undefined) return words.typedMeanwhile(renamed.key.name);
      const moved = { ...renamed.edit, at: from + (renamed.edit.at - renamed.key.from) };
      // TypeScript does not answer, or does not link the name (a branch with no dependencies):
      // the name changes in this file alone and says so, rather than staying in the form only.
      const inFileOnly = async () => {
        const refused = await fieldEdit(moved);
        if (refused === undefined) {
          commands.say(words.notFollowed(renamed.key.name, renamed.edit.name));
        }
        return refused;
      };
      if (!languageReady) return inFileOnly();
      return commands.renameAt(from, renamed.key.name, renamed.edit.name, inFileOnly);
    });
  };
}
