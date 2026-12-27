import { syncImports } from "./edit-imports";
import { addToModule, edited, moduleIn } from "./edit-module";

/**
 * The text of `module` with the class of a workflow, which `own` is the alias of the file of, imported
 * and listed in its providers.
 */
export function listedIn(module: { path: string; text: string }, className: string, own: string) {
  // The module: what it imports, then what it lists.
  const [imported] = edited(module.path, module.text, (writer) => {
    moduleIn(writer);
    syncImports(writer, [], [className], own);
  });
  const [text] = edited(module.path, imported, (writer) =>
    addToModule(writer, moduleIn(writer), "providers", className),
  );
  return text;
}
