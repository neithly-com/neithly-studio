import { misplacedNames, PUBLIC_FILE, sharedImports, sharedWhole } from "./imports";

/** What is wrong in how the files of an extension name the others (ADR 0107). */
export function sharingProblems(
  id: string,
  sources: readonly string[],
  files: Readonly<Record<string, string>>,
) {
  const read = sources
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => ({ path, text: files[path] ?? "" }))
    .map((file) => ({ ...file, imports: sharedImports(file.text) }));
  const needed = new Map(
    read.flatMap(({ path, imports }) =>
      imports.filter((each) => !each.optional).map((each) => [each.id, path] as const),
    ),
  );
  return read.flatMap(({ path, text, imports }) => [
    ...misplacedNames(text).map(
      (name) =>
        `${path}: "${name}" is not the name of an extension in an import or in optional(…): write "#extensions/owner/name" there, which reaches what its public.ts shares`,
    ),
    ...(imports.some((each) => each.id === id)
      ? [`${path}: it imports its own extension: write the path of the file, as "./public"`]
      : []),
    // Even for a type: the project of who does without it could not compile that import.
    ...imports
      .filter((each) => each.optional && needed.has(each.id))
      .map(
        (each) =>
          `${path}: ${each.id} is read with optional(…), and imported in ${needed.get(each.id)}: import it everywhere if you need it, else nowhere, not even for a type`,
      ),
    ...(path === PUBLIC_FILE
      ? sharedWhole(text).map(
          (name) =>
            `${path}: export * from "${name}" does not say what is shared: name it, as export { … } from "${name}"`,
        )
      : []),
  ]);
}
