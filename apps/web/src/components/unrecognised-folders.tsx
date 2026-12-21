import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { ApplicationsRead, Project } from "#src/api/generated/api.schemas";

/**
 * The folders of apps/* that are not applications, and why: those no application of the project
 * has (an application whose folder is no longer one says it in its own row).
 */
export function UnrecognisedFolders({
  project,
  read,
}: {
  project: Project;
  read: ApplicationsRead | undefined;
}) {
  const { t } = useTranslation("projects");
  const id = useId();
  const folders = (read?.unrecognised ?? []).filter(
    (folder) => !project.applications.some((application) => application.slug === folder.folder),
  );
  if (folders.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-semibold">
        {t("applications.unrecognisedTitle")}
      </h3>
      <ul aria-labelledby={id} className="flex flex-col gap-2">
        {folders.map((folder) => (
          <li
            key={folder.folder}
            className="flex flex-col gap-1 rounded-lg border border-dashed p-3 text-sm"
          >
            <span className="font-mono text-xs">apps/{folder.folder}</span>
            <span className="text-muted-foreground">
              {t(`applications.reason.${folder.reason}`)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
