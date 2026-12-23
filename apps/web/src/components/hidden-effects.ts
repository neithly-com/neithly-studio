import { hiddenEffects, type Problem, readFile } from "@repo/element-index";
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  getReadDraftQueryOptions,
  getReadRepositoryFileQueryOptions,
} from "#src/api/generated/api";
import type { Draft, RepositoryFile } from "#src/api/generated/api.schemas";

const APPLICATION = /^apps\/[^/]+\/src\//;

/**
 * The calls of a workflow to a helper that reads the clock or draws a random value, which the
 * checks of its own file cannot see: the files it imports are read, their draft when they have one.
 */
export function useHiddenEffects(
  projectId: string,
  branch: string,
  path: string,
  text: string | undefined,
  drafted: readonly string[],
): Problem[] {
  const source = path.endsWith(".workflow.ts") ? APPLICATION.exec(path)?.[0] : undefined;
  // The specifiers only, as one string: the files are asked again when an import changes, not at
  // each keystroke.
  const specifiers =
    source === undefined || text === undefined
      ? ""
      : [...new Set(Object.values(readFile(path, text).imports))]
          .filter((from) => from.startsWith("#src/"))
          .toSorted()
          .join("\n");
  const imported = useMemo(
    () =>
      specifiers === ""
        ? []
        : specifiers
            .split("\n")
            .map((from) => ({ from, path: `${source}${from.slice("#src/".length)}.ts` })),
    [specifiers, source],
  );
  const options = { query: { staleTime: 30_000, retry: false } };
  const committed = useQueries({
    queries: imported.map((file) =>
      getReadRepositoryFileQueryOptions(projectId, { branch, path: file.path }, options),
    ),
    combine: (results) => results.map((result) => result.data as RepositoryFile | undefined),
  });
  const drafts = useQueries({
    queries: imported
      .filter((file) => drafted.includes(file.path))
      .map((file) => getReadDraftQueryOptions(projectId, { branch, path: file.path }, options)),
    combine: (results) => results.map((result) => result.data as Draft | undefined),
  });
  return useMemo(() => {
    if (source === undefined || text === undefined) return [];
    const texts = new Map(
      imported.flatMap((file, index) => {
        const draft = drafts.find((each) => each?.path === file.path);
        const read = draft ?? committed[index];
        return read?.encoding === "utf-8" && read.content !== null && read.content !== undefined
          ? [[file.from, read.content] as const]
          : [];
      }),
    );
    return hiddenEffects({ path, text }, texts);
  }, [source, path, text, imported, committed, drafts]);
}
