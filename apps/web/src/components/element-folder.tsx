import { useQueries, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { getReadRepositoryTreeQueryOptions } from "#src/api/generated/api";
import type { Drafts } from "#src/api/generated/api.schemas";
import { sourceOf, useSourceFolders } from "#src/components/new-element";
import { Combobox } from "#src/components/ui/combobox";
import { Field } from "#src/components/ui/field";
import { RequiredLabel } from "#src/components/ui/required-label";

const isMissing = (error: unknown) => (error as { status?: number } | null)?.status === 404;

/**
 * The source of each application of the branch that can hold an element, those only drafts make
 * included: a module must provide it, which a website or an API in another language has none of.
 */
function useApplicationSources({
  projectId,
  branch,
  drafts,
  enabled,
}: {
  projectId: string;
  branch: string;
  drafts: Drafts;
  enabled: boolean;
}): { sources: string[] | undefined; failure: unknown } {
  const read = (path: string, on: boolean) =>
    getReadRepositoryTreeQueryOptions(
      projectId,
      { branch, path },
      { query: { enabled: on, retry: false, staleTime: 30_000 } },
    );
  const tree = useQuery(read("apps", enabled));
  const added = drafts.drafts.flatMap((draft) => (draft.kind === "added" ? [draft.path] : []));
  const candidates = [
    ...new Set([
      ...(tree.data?.entries ?? []).flatMap((entry) =>
        entry.type === "folder" ? [`${entry.path}/src`] : [],
      ),
      ...added.flatMap((path) => sourceOf(path) ?? []),
    ]),
  ].toSorted();
  const inside = useQueries({ queries: candidates.map((source) => read(source, enabled)) });

  // With no application on the branch, it has no folder `apps/`; one with no `src/` holds none.
  const failure = [tree, ...inside].find(
    (query) => query.data === undefined && query.isError && !isMissing(query.error),
  )?.error;
  const known =
    (tree.data !== undefined || isMissing(tree.error)) &&
    inside.every((query) => query.data !== undefined || isMissing(query.error));
  const sources = candidates.filter((source, at) =>
    [
      ...(inside[at]?.data?.entries ?? []).flatMap((entry) =>
        entry.type === "file" ? [entry.path] : [],
      ),
      ...added.filter((path) => path.startsWith(`${source}/`)),
    ].some((path) => path.endsWith(".module.ts")),
  );
  // A failed read stays cached: not said of a window that did not ask.
  return { sources: known ? sources : undefined, failure: enabled ? failure : undefined };
}

/**
 * The folder a new element goes in: the one its window opened on, another once chosen. Opened
 * outside an application, the sources of the applications are offered, and the only one is taken.
 */
export function useElementFolder({
  projectId,
  branch,
  folder,
  drafts,
  open,
}: {
  projectId: string;
  branch: string;
  folder: string;
  drafts: Drafts;
  open: boolean;
}) {
  const [chosen, setChosen] = useState<string>();
  const outside = sourceOf(folder) === undefined;
  const { sources, failure } = useApplicationSources({
    projectId,
    branch,
    drafts,
    enabled: open && outside,
  });
  const place = chosen ?? (outside && sources?.length === 1 ? sources[0]! : folder);
  const own = useSourceFolders({ projectId, branch, folder: place, drafts, open });
  return {
    place,
    /** Whether an application holds it: until then, there is nothing to say of the place. */
    placed: sourceOf(place) !== undefined,
    folders: outside ? [...new Set([...(sources ?? []), ...own])].toSorted() : own,
    /** The branch holds no application to put it in. */
    noApplication: outside && sources?.length === 0,
    /** Why the applications could not be read, when they could not. */
    failure,
    choose: setChosen,
    reset: () => setChosen(undefined),
  };
}

export function ElementFolderField({
  folder,
  disabled,
}: {
  folder: ReturnType<typeof useElementFolder>;
  disabled: boolean;
}) {
  const { t } = useTranslation("creating");
  const id = useId();
  return (
    <Field>
      <RequiredLabel htmlFor={id}>{t("folder")}</RequiredLabel>
      <Combobox
        id={id}
        value={folder.placed ? folder.place : ""}
        required
        mono
        disabled={disabled || folder.folders.length === 0}
        placeholder={t("folderChoose")}
        options={folder.folders.map((path) => ({ value: path, label: `${path}/` }))}
        onValueChange={folder.choose}
      />
    </Field>
  );
}
