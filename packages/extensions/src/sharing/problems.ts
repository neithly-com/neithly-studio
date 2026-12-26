import { misplacedNames, sharedImports } from "./imports";

/** What is wrong in how the files of an extension name the others (ADR 0107). */
export function sharingProblems(
  id: string,
  sources: readonly string[],
  files: Readonly<Record<string, string>>,
) {
  return sources
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => ({ path, text: files[path] ?? "" }))
    .flatMap(({ path, text }) => [
      ...misplacedNames(text).map(
        (name) =>
          `${path}: "${name}" is not the name of an extension in an import or in optional(…): write "#extensions/owner/name" there, which reaches what its public.ts shares`,
      ),
      ...(sharedImports(text).some((each) => each.id === id)
        ? [`${path}: it imports its own extension: write the path of the file, as "./public"`]
        : []),
    ]);
}
