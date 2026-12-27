import { createModule, modulePathOf } from "./create-module";
import { type Creation, namesOf } from "./create-workflow";
import { aliasOf } from "./edit-module";
import { listedIn } from "./listed-workflow";

/**
 * A workflow that the tool writes whole, for an extension to call (`engine.callWorkflow`), with no
 * route: in a new module of the application, `folder`, listed in the imports of `appModule`. It is
 * the project's code from then on. `source` is its text; the slug names its file and its class.
 */
export function createCalledWorkflow(
  { folder, slug, source }: { folder: string; slug: string; source: string },
  appModule: { path: string; text: string },
): Creation {
  const made = createModule(folder, appModule);
  if ("refused" in made) return made;
  const path = `${folder}/workflows/${slug}.workflow.ts`;
  const modulePath = modulePathOf(folder);
  const module = made.files.find((file) => file.path === modulePath);
  if (!module) return { refused: `${modulePath} was not written` };
  const own = aliasOf(path);
  if (own === undefined) return { refused: `${path} is not in an application` };
  const text = listedIn({ path: modulePath, text: module.text }, namesOf(slug).className, own);
  return {
    files: [
      ...made.files.map((file) => (file === module ? { ...file, text } : file)),
      { path, text: source, added: true },
    ],
  };
}
