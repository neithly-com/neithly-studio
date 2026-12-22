import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { getReadRepositoryTreeQueryOptions } from "#src/api/generated/api";
import type { Drafts } from "#src/api/generated/api.schemas";
import { sourceOf, useSourceFolders } from "#src/components/new-element";
import { Combobox } from "#src/components/ui/combobox";
import { Field } from "#src/components/ui/field";
import { RequiredLabel } from "#src/components/ui/required-label";

/** The source of each application of the branch, those only drafts make included. */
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
}) {
  const tree = useQuery(
    getReadRepositoryTreeQueryOptions(
      projectId,
      { branch, path: "apps" },
      { query: { enabled, retry: false, staleTime: 30_000 } },
    ),
  );
  const drafted = drafts.drafts.flatMap((draft) =>
    draft.kind === "added" ? (sourceOf(draft.path) ?? []) : [],
  );
  const committed = (tree.data?.entries ?? []).flatMap((entry) =>
    entry.type === "folder" ? [`${entry.path}/src`] : [],
  );
  // With no application on the branch, it has no folder `apps/`.
  const read =
    tree.data !== undefined || (tree.error as { status?: number } | null)?.status === 404;
  return read ? [...new Set([...committed, ...drafted])].toSorted() : undefined;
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
  const sources = useApplicationSources({ projectId, branch, drafts, enabled: open && outside });
  const place = chosen ?? (outside && sources?.length === 1 ? sources[0]! : folder);
  const own = useSourceFolders({ projectId, branch, folder: place, drafts, open });
  return {
    place,
    /** Whether an application holds it: until then, there is nothing to say of the place. */
    placed: sourceOf(place) !== undefined,
    folders: outside ? [...new Set([...(sources ?? []), ...own])].toSorted() : own,
    /** The branch holds no application to put it in. */
    noApplication: outside && sources?.length === 0,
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
        mono
        disabled={disabled || folder.folders.length === 0}
        placeholder={t("folderChoose")}
        options={folder.folders.map((path) => ({ value: path, label: `${path}/` }))}
        onValueChange={folder.choose}
      />
    </Field>
  );
}
