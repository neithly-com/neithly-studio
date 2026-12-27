import {
  CONTROLLER_FILE,
  EXTENSIONS_FILE,
  type IndexedElement,
  kindOfPath,
  readFile,
  SERVICE_FILE,
  usesWithDrafts,
  withDrafts,
} from "@repo/element-index";
import { keepPreviousData, type UseQueryResult, useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import {
  getReadDraftQueryOptions,
  useListDrafts,
  useReadElementIndex,
} from "#src/api/generated/api";
import type { Draft, ElementIndex, ElementIndexElementsItem } from "#src/api/generated/api.schemas";

/** The index of a branch, its elements those of its drafts where they have one. */
export type IndexWithDrafts = Omit<ElementIndex, "elements"> & {
  elements: (ElementIndexElementsItem | IndexedElement)[];
};

/** The shortest wait, after the last change of a draft, before the project is checked again. */
const PAUSE_MS = 2000;
/** The longest, for a project whose check takes long: it is asked for four times its duration. */
const LONGEST_PAUSE_MS = 30_000;

/**
 * `value`, once it has stopped changing for `delayMs`; at once while it had none. What the
 * console asks of the server for the typing of a draft goes through it, so as to ask after a
 * pause and not at each keystroke.
 */
function useSettled(value: string, delayMs: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  // Nothing was settled yet (no draft): the first ones are checked at once.
  return settled === "" ? value : settled;
}

/** Each draft read, or undefined while it is not: the same array while none changes. */
export const drafted = (results: UseQueryResult<Draft, unknown>[]) =>
  results.map((result) => result.data);

/**
 * The index of a branch with its drafts over it (V3-ajouter-etape): what a creation saved as
 * drafts (a table, an event, a function and its module), or a file changed and not committed, is
 * known as the branch will know it once committed. Only the drafts of element files, of modules, of
 * the lists of extensions, and of controllers and services (for the permissions they ask for) are
 * read: the others declare nothing. A draft not read yet leaves its file as the branch has it.
 * Nothing is read while it is not `enabled`: a dialog that is closed.
 */
export function useIndexWithDrafts(
  projectId: string,
  branch: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const index = useReadElementIndex(
    projectId,
    { branch },
    { query: { enabled, staleTime: 30_000 } },
  );
  const drafts = useListDrafts(projectId, { branch }, { query: { enabled, staleTime: 10_000 } });
  const declaring = useMemo(
    () =>
      (drafts.data?.drafts ?? []).filter(
        ({ path }) =>
          kindOfPath(path) !== undefined ||
          EXTENSIONS_FILE.test(path) ||
          CONTROLLER_FILE.test(path) ||
          SERVICE_FILE.test(path),
      ),
    [drafts.data],
  );
  const read = useQueries({
    queries: declaring
      .filter((draft) => draft.kind !== "deleted" && draft.encoding === "utf-8")
      .map((draft) =>
        getReadDraftQueryOptions(
          projectId,
          { branch, path: draft.path },
          // As the pane of the file reads it: what it saves is set in the cache.
          { query: { enabled, staleTime: Number.POSITIVE_INFINITY, retry: false } },
        ),
      ),
    combine: drafted,
  });
  // What only the whole project can say (a route no application serves, a workflow in no module,
  // a service that calls over HTTP in a transaction…) is made by the server over the head with the
  // drafts over it (#2093): from the commit alone, it said nothing of a branch that had a draft.
  const hasDrafts = (drafts.data?.drafts.length ?? 0) > 0;
  const signature = (drafts.data?.drafts ?? [])
    .map((draft) => `${draft.path}@${draft.updatedAt}`)
    .join(",");
  const [tookMs, setTookMs] = useState(0);
  const settled = useSettled(signature, Math.min(LONGEST_PAUSE_MS, Math.max(PAUSE_MS, 4 * tookMs)));
  const made = useReadElementIndex(
    projectId,
    { branch, drafts: "true" },
    {
      query: {
        enabled: enabled && hasDrafts,
        // Asked again when the drafts (settled) change, not by the passing of time.
        queryKey: ["element-index-drafted", projectId, branch, settled],
        staleTime: Number.POSITIVE_INFINITY,
        placeholderData: keepPreviousData,
        retry: false,
      },
    },
  );
  const madeTook = made.data?.tookMs;
  // How long the last check took sets the pause before the next one.
  if (madeTook !== undefined && madeTook !== tookMs) setTookMs(madeTook);
  const data = useMemo((): IndexWithDrafts | undefined => {
    if (!index.data) return undefined;
    if (declaring.length === 0) return index.data;
    const files = read.flatMap((draft) =>
      draft && draft.encoding === "utf-8" && draft.content !== null
        ? [readFile(draft.path, draft.content)]
        : [],
    );
    const deleted = [
      ...declaring.flatMap((draft) => (draft.kind === "deleted" ? [draft.path] : [])),
      ...read.flatMap((draft) => (draft && draft.content === null ? [draft.path] : [])),
    ];
    return {
      ...index.data,
      elements: withDrafts(index.data.elements, files, deleted),
      // The permissions a draft asks for, a controller or a service included.
      permissionUses: usesWithDrafts(index.data.permissionUses, files, deleted),
    };
  }, [index.data, declaring, read]);
  return {
    data,
    /** The index could not be read, and there is none from before. */
    failed: index.isError && !index.data,
    retry: () => index.refetch(),
    /** The drafts of the branch, as listed: what a creation starts from. */
    drafts: drafts.data,
    /**
     * What is wrong in the project: with drafts, as the server made it over them; until it has,
     * those of the head, which a draft may have mended or made (`current` is then false).
     */
    problems: hasDrafts ? (made.data?.problems ?? index.data?.problems) : index.data?.problems,
    current: !hasDrafts || made.data !== undefined,
    /** The server could not make the index with the drafts: the problems are the last commit's. */
    atCommit: hasDrafts && made.data?.atCommit === true,
  };
}
